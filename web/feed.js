// A live event invalidates the current snapshot. Reload the authorized projection
// so a missing event never leaves a partially reconstructed pair on screen.
export async function follow(path, token, cursor, signal, refresh) {
  const response = await fetch("/" + path + "/feed?after=" + cursor, {
    headers: { Authorization: "Bearer " + token, Accept: "text/event-stream" },
    signal,
  });
  if (!response.ok) return;
  const reader = response.body.pipeThrough(new TextDecoderStream()).getReader();
  let buffer = "";
  while (!signal.aborted) {
    const { value, done } = await reader.read();
    if (done) return;
    buffer += value;
    const lines = buffer.split("\n");
    buffer = lines.pop();
    for (const line of lines) {
      if (!line.startsWith("data:")) continue;
      const event = JSON.parse(line.substring(5));
      if (
        signal.aborted ||
        !Number.isSafeInteger(event.version) ||
        event.version <= cursor
      )
        continue;
      cursor = event.version;
      await refresh();
    }
  }
}
