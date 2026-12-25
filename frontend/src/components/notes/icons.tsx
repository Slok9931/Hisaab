import {
  AArrowDown, AlignCenter, AlignLeft, AlignRight, Baseline, Bold, Check, ChevronRight, ClipboardCopy, Code, Columns3, FileCode, Heading1, Heading2, Heading3, Highlighter, Italic,
  Link, List, ListChecks, ListIndentDecrease, ListIndentIncrease, ListOrdered, Minus, Pilcrow, Pin, PinOff, Plus, Printer, Quote, Redo2, RemoveFormatting, Rows3, SquareCode, Strikethrough,
  Subscript, Superscript, Table, TableProperties, Trash2, Underline, Undo2,
} from "lucide-react";

/** The pictures of the editor, loaded together with it. */
export const icons = {
  smaller: AArrowDown, center: AlignCenter, left: AlignLeft, right: AlignRight, colour: Baseline, bold: Bold, check: Check, toggle: ChevronRight, copy: ClipboardCopy, code: Code,
  column: Columns3, language: FileCode, h1: Heading1, h2: Heading2, h3: Heading3, highlight: Highlighter, italic: Italic, link: Link, bullets: List, checks: ListChecks, outdent: ListIndentDecrease,
  indent: ListIndentIncrease, numbers: ListOrdered, divider: Minus, text: Pilcrow, pin: Pin, unpin: PinOff, plus: Plus, print: Printer, quote: Quote, redo: Redo2, clear: RemoveFormatting,
  row: Rows3, codeBlock: SquareCode, strike: Strikethrough, sub: Subscript, sup: Superscript, table: Table, header: TableProperties, trash: Trash2, underline: Underline, undo: Undo2,
};
export type IconName = keyof typeof icons;
export const I = ({ name }: { name: IconName }) => {
  const Shape = icons[name];
  return <Shape size={19} strokeWidth={1.9} aria-hidden="true" />;
};
