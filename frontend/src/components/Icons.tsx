import type { ReactNode } from "react";

function Icon({ children }: { children: ReactNode }) {
  return (
    <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor"
      strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      {children}
    </svg>
  );
}

export const ChatIcon = () => <Icon><path d="M21 12a8 8 0 0 1-8 8H4l2-3a8 8 0 1 1 15-5Z" /></Icon>;
export const BriefcaseIcon = () => (
  <Icon><rect x="3" y="7" width="18" height="13" rx="2" /><path d="M9 7V4h6v3M3 12h18" /></Icon>
);
export const WalletIcon = () => (
  <Icon><path d="M4 6h14v3M4 6v13h17V9H4" /><path d="M16 14h.01" /></Icon>
);
export const TasksIcon = () => <Icon><path d="m4 7 2 2 3-4M4 17l2 2 3-4M13 7h7M13 17h7" /></Icon>;
export const PlusIcon = () => <Icon><path d="M12 5v14M5 12h14" /></Icon>;
export const BackIcon = () => <Icon><path d="m15 5-7 7 7 7" /></Icon>;
export const ForwardIcon = () => <Icon><path d="m9 5 7 7-7 7" /></Icon>;
export const BellIcon = () => <Icon><path d="M6 16V11a6 6 0 0 1 12 0v5l2 2H4l2-2ZM10 21h4" /></Icon>;
export const RepeatIcon = () => <Icon><path d="M4 11V9a3 3 0 0 1 3-3h12M16 3l3 3-3 3M20 13v2a3 3 0 0 1-3 3H5M8 21l-3-3 3-3" /></Icon>;
export const CalendarIcon = () => <Icon><rect x="4" y="5" width="16" height="16" rx="2" /><path d="M4 10h16M8 3v4M16 3v4" /></Icon>;
export const LogoutIcon = () => <Icon><path d="M10 4H5v16h5M15 8l4 4-4 4M19 12H9" /></Icon>;
export const SendIcon = () => <Icon><path d="m4 12 16-8-6 16-3-7-7-1Z" /></Icon>;
export const DownIcon = () => <Icon><path d="M12 5v14M6 13l6 6 6-6" /></Icon>;
export const AttachIcon = () => <Icon><path d="m20 11-8.5 8.5a5 5 0 0 1-7-7L13 4a3.5 3.5 0 0 1 5 5l-8.5 8.5a2 2 0 0 1-3-3L14 7" /></Icon>;
export const SmileIcon = () => (
  <Icon><circle cx="12" cy="12" r="9" /><path d="M8 14a5 5 0 0 0 8 0M9 9h.01M15 9h.01" /></Icon>
);
export const MicIcon = () => (
  <Icon><rect x="9" y="3" width="6" height="11" rx="3" /><path d="M5 11a7 7 0 0 0 14 0M12 18v3" /></Icon>
);
export const CloseIcon = () => <Icon><path d="M6 6l12 12M18 6 6 18" /></Icon>;
export const ReplyIcon = () => <Icon><path d="M9 7 4 12l5 5M4 12h9a7 7 0 0 1 7 7" /></Icon>;
export const MoreIcon = () => <Icon><path d="M5 12h.01M12 12h.01M19 12h.01" strokeWidth="3" /></Icon>;
export const SearchIcon = () => <Icon><circle cx="11" cy="11" r="7" /><path d="m16 16 5 5" /></Icon>;
export const FileIcon = () => <Icon><path d="M14 3H6v18h12V7l-4-4Zm0 0v4h4" /></Icon>;
export const DownloadIcon = () => <Icon><path d="M12 4v11M7 11l5 5 5-5M5 20h14" /></Icon>;
export const CopyIcon = () => (
  <Icon><rect x="9" y="9" width="11" height="11" rx="2" /><path d="M5 15H4V4h11v1" /></Icon>
);
export const EditIcon = () => <Icon><path d="M4 20h4L19 9l-4-4L4 16v4Z" /></Icon>;
export const TrashIcon = () => <Icon><path d="M4 7h16M9 7V4h6v3M6 7l1 13h10l1-13" /></Icon>;
export const CheckIcon = () => <Icon><path d="m5 12 5 5 9-10" /></Icon>;
/** One tick for sent, two overlapping ticks for read. */
export const TicksIcon = ({ double }: { double: boolean }) => (
  <svg width={double ? 17 : 12} height="11" viewBox={double ? "0 0 17 11" : "0 0 12 11"} fill="none"
    stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
    <path d="m1 6 3 3.5L10.5 1.5" />
    {double && <path d="m8 8.5 1 1L15.5 1.5" />}
  </svg>
);
const Solid = ({ d }: { d: string }) => (
  <svg width="20" height="20" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true"><path d={d} /></svg>
);
export const PlayIcon = () => <Solid d="M8 5.6v12.8a1 1 0 0 0 1.5.9l10.4-6.4a1 1 0 0 0 0-1.8L9.5 4.7A1 1 0 0 0 8 5.6Z" />;
export const PauseIcon = () => <Solid d="M7 5h3.5v14H7zM13.5 5H17v14h-3.5z" />;
/** Google's own mark, in its required colours. */
export const GoogleIcon = () => (
  <svg width="20" height="20" viewBox="0 0 48 48" aria-hidden="true">
    <path fill="#EA4335" d="M24 9.5c3.54 0 6.71 1.22 9.21 3.6l6.85-6.85C35.9 2.38 30.47 0 24 0 14.62 0 6.51 5.38 2.56 13.22l7.98 6.19C12.43 13.72 17.74 9.5 24 9.5z" />
    <path fill="#4285F4" d="M46.98 24.55c0-1.57-.15-3.09-.38-4.55H24v9.02h12.94c-.58 2.96-2.26 5.48-4.78 7.18l7.73 6c4.51-4.18 7.09-10.36 7.09-17.65z" />
    <path fill="#FBBC05" d="M10.53 28.59c-.48-1.45-.76-2.99-.76-4.59s.27-3.14.76-4.59l-7.98-6.19C.92 16.46 0 20.12 0 24c0 3.88.920 7.54 2.56 10.78l7.97-6.19z" />
    <path fill="#34A853" d="M24 48c6.48 0 11.93-2.13 15.89-5.81l-7.73-6c-2.15 1.45-4.92 2.3-8.16 2.3-6.26 0-11.57-4.22-13.47-9.91l-7.98 6.19C6.51 42.62 14.62 48 24 48z" />
  </svg>
);
