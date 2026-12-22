import { models, ocrRepository } from './modelCatalog';
import { trackDownloadProgress } from './modelProgress';
import type { DeviceTier, ModelId } from '../types/steptrace';

type Transformers = typeof import('@huggingface/transformers');
type Generator = Awaited<ReturnType<Transformers['pipeline']>> & ((
  messages: { role: 'user'; content: string }[], options: { max_new_tokens: number; do_sample: false; return_full_text: false },
) => Promise<{ generated_text: string }[]>);
type VisionModel = Awaited<ReturnType<Transformers['AutoModelForImageTextToText']['from_pretrained']>>;
type Processor = Awaited<ReturnType<Transformers['AutoProcessor']['from_pretrained']>>;
type Request =
  | { action: 'load'; id: ModelId; tier: DeviceTier }
  | { action: 'hint'; prompt: string }
  | { action: 'ocr'; image: Blob; tier: DeviceTier };

let generator: Generator | undefined;
let modelKey = '';
let vision: { model: VisionModel; processor: Processor } | undefined;

async function library() {
  const transformers = await import('@huggingface/transformers');
  transformers.env.allowLocalModels = false;
  transformers.env.useBrowserCache = true;
  if (transformers.env.backends.onnx?.wasm) transformers.env.backends.onnx.wasm.numThreads = 1;
  return transformers;
}

async function precision(tier: DeviceTier) {
  if (tier === 'constrained') return { device: 'wasm', dtype: 'q4' } as const;
  const adapter = await (navigator as Navigator & {
    gpu?: { requestAdapter(): Promise<{ features: ReadonlySet<string> } | null> };
  }).gpu?.requestAdapter();
  if (!adapter) return { device: 'wasm', dtype: 'q4' } as const;
  return { device: 'webgpu', dtype: adapter.features.has('shader-f16') ? 'q4f16' : 'q4' } as const;
}

self.onmessage = async ({ data }: MessageEvent<Request & { requestId: number }>) => {
  const send = (payload: object) => self.postMessage({ requestId: data.requestId, ...payload });
  const progress = trackDownloadProgress(percentage => send({ progress: percentage }));
  try {
    let text = '';
    if (data.action === 'load') {
      if (generator && modelKey !== data.id + data.tier) {
        await generator.dispose();
        generator = undefined;
      }
      if (!generator) {
        const { pipeline } = await library();
        generator = await pipeline('text-generation', models[data.id].repository, {
          ...await precision(data.tier), progress_callback: progress,
        }) as Generator;
        // Compile the first inference while the drawer still reports loading.
        await generator([{ role: 'user', content: 'Say ready.' }], {
          max_new_tokens: 1, do_sample: false, return_full_text: false,
        });
        modelKey = data.id + data.tier;
      }
    } else if (data.action === 'hint') {
      if (!generator) throw new Error('No hint model loaded.');
      const output = await generator([{ role: 'user', content: data.prompt }], {
        max_new_tokens: 100, do_sample: false, return_full_text: false,
      });
      const [result] = output as { generated_text: string }[];
      text = typeof result?.generated_text === 'string' ? result.generated_text : '';
    } else {
      const { AutoProcessor, AutoModelForImageTextToText, BaseStreamer, RawImage, Tensor } = await library();
      if (!vision) {
        const processor = await AutoProcessor.from_pretrained(ocrRepository);
        const model = await AutoModelForImageTextToText.from_pretrained(ocrRepository, {
          ...await precision(data.tier),
          // GLM-OCR ships one external weight file per quantized ONNX graph.
          use_external_data_format: true,
          progress_callback: progress,
        });
        vision = { processor, model };
      }
      send({ progress: 'reading' });
      const image = await RawImage.fromBlob(data.image);
      const messages = [{ role: 'user' as const, content: [{ type: 'image' as const }, { type: 'text' as const, text: 'Formula Recognition:' }] }];
      const prompt = vision.processor.apply_chat_template(messages, { add_generation_prompt: true, tokenize: false });
      const inputs = await vision.processor(prompt, [image]);
      let promptPending = true;
      let tokens = 0;
      const streamer = new class extends BaseStreamer {
        put(batch: bigint[][]) {
          // The first batch contains the input prompt, before recognition starts.
          if (promptPending) {
            promptPending = false;
            return;
          }
          tokens += batch[0].length;
          send({ progress: { tokens } });
        }
        end() {}
      }();
      const output = await vision.model.generate({ ...inputs, do_sample: false, max_new_tokens: 500, streamer });
      if (!(output instanceof Tensor)) throw new Error('Unexpected OCR output.');
      text = vision.processor.batch_decode(output.slice(null, [inputs.input_ids.dims.at(-1), null]), {
        skip_special_tokens: true,
      })[0]?.trim() ?? '';
    }
    send({ text });
  } catch (error) {
    send({ error: error instanceof Error ? error.message : 'Local model unavailable.' });
  }
};
