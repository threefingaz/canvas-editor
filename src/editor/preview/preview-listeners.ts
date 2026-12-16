// The listeners of an application of a preview, by frame. A listener names
// the frames it listens to: one id, or a list of ids (a group of several
// frames). A preview of one frame calls only the listeners of that frame,
// thus an edit of one screen wakes no frame of a different one. An id is the
// id of a frame (`frame-id.ts`), never `screenIdOf` of it.

export type PreviewFrames = string | readonly string[]

export type PreviewListeners = {
  // Adds `listener` for `frames`; returns its stop, which removes only it.
  add(frames: PreviewFrames, listener: () => void): () => void
  // Calls each listener of `frameId`.
  notify(frameId: string): void
}

export function listensTo(frames: PreviewFrames, frameId: string): boolean {
  if (typeof frames === 'string') return frames === frameId
  return frames.includes(frameId)
}

export function createPreviewListeners(): PreviewListeners {
  const entries = new Set<{ frames: PreviewFrames; listener: () => void }>()
  return {
    add(frames, listener) {
      const entry = { frames, listener }
      entries.add(entry)
      return () => {
        entries.delete(entry)
      }
    },
    notify(frameId) {
      for (const entry of [...entries]) if (listensTo(entry.frames, frameId)) entry.listener()
    },
  }
}
