import { Extension, type Editor } from "@tiptap/core";
import { Plugin, PluginKey } from "@tiptap/pm/state";
import { Decoration, DecorationSet } from "@tiptap/pm/view";

interface Cursor { position: number; name: string; color: string }

const key = new PluginKey<Cursor | null>("remoteCursor");

/** Draws a teammate's cursor. It keeps its place in the text while the visitor types. */
export const RemoteCursor = Extension.create({
  name: "remoteCursor",
  addProseMirrorPlugins: () => [
    new Plugin<Cursor | null>({
      key,
      state: {
        init: () => null,
        apply(transaction, cursor) {
          const next = transaction.getMeta(key) as Cursor | null | undefined;
          if (next !== undefined) return next;
          return cursor && { ...cursor, position: transaction.mapping.map(cursor.position) };
        },
      },
      props: {
        decorations(state) {
          const cursor = key.getState(state);
          if (!cursor) return null;
          const draw = () => {
            const caret = document.createElement("span");
            caret.className = "remote-cursor";
            caret.dataset.name = cursor.name;
            caret.style.setProperty("--cursor", cursor.color);
            return caret;
          };
          return DecorationSet.create(state.doc, [Decoration.widget(cursor.position, draw, { key: cursor.name, side: 1 })]);
        },
      },
    }),
  ],
});

export function setCursor(editor: Editor, cursor: Cursor | null) {
  editor.view.dispatch(editor.state.tr.setMeta(key, cursor));
}

export function typeAtCursor(editor: Editor, text: string) {
  const cursor = key.getState(editor.state);
  if (cursor) editor.view.dispatch(editor.state.tr.insertText(text, cursor.position).setMeta("addToHistory", false));
}
