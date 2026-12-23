export interface User {
  email: string;
  name: string;
  picture: string | null;
}

export interface BotButton {
  row: number;
  column: number;
  text: string;
  kind: "action" | "link" | "unsupported";
  url: string | null;
}

export interface Message {
  id: number;
  outgoing: boolean;
  text: string;
  sent_at: string;
  edited: boolean;
  attachment: string | null;
  buttons: BotButton[][];
}

export interface PendingMessage {
  key: string;
  text: string;
  failed: boolean;
}

export interface History {
  messages: Message[];
  has_more: boolean;
}
