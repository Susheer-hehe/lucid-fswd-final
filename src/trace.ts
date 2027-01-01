import {
  BasicTracerProvider,
  SimpleSpanProcessor,
} from "@opentelemetry/sdk-trace-base";
import { trace, ROOT_CONTEXT, Span } from "@opentelemetry/api";
import { AsyncLocalStorage } from "node:async_hooks";
const scope = new AsyncLocalStorage<Span>();
const provider = new BasicTracerProvider({
  spanProcessors: [
    new SimpleSpanProcessor({
      export(spans, done) {
        for (const span of spans)
          console.log(
            JSON.stringify({
              name: span.name,
              trace: span.spanContext().traceId,
              span: span.spanContext().spanId,
              parent: span.parentSpanContext?.spanId,
              ms: span.duration[0] * 1000 + span.duration[1] / 1e6,
            }),
          );
        done({ code: 0 });
      },
      async shutdown() {},
    }),
  ],
});
const tracer = provider.getTracer("lucid");
export function carrier() {
  return JSON.stringify(scope.getStore()?.spanContext() || null);
}
export function begin(name: string, parent?: string) {
  const ctx = parent ? JSON.parse(parent) : scope.getStore()?.spanContext();
  return tracer.startSpan(
    name,
    {},
    ctx ? trace.setSpanContext(ROOT_CONTEXT, ctx) : ROOT_CONTEXT,
  );
}
export function within<T>(span: Span, fn: () => T) {
  return scope.run(span, fn);
}
export async function traced<T>(
  name: string,
  fn: () => Promise<T>,
  parent?: string,
) {
  const span = begin(name, parent);
  try {
    return await within(span, fn);
  } finally {
    span.end();
  }
}
