import { Mark } from "@tiptap/core";

/** Ties a range of text to a comment thread. The thread itself lives in the database. */
export const CommentMark = Mark.create({
  name: "comment",
  inclusive: false,
  excludes: "", // Two threads can overlap.
  addAttributes: () => ({
    id: {
      default: null,
      parseHTML: (element) => element.dataset.comment,
      renderHTML: ({ id }) => ({ "data-comment": id }),
    },
  }),
  parseHTML: () => [{ tag: "span[data-comment]" }],
  renderHTML: ({ HTMLAttributes }) => ["span", HTMLAttributes, 0],
});
