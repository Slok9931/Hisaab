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
export const LogoutIcon = () => <Icon><path d="M10 4H5v16h5M15 8l4 4-4 4M19 12H9" /></Icon>;
export const SendIcon = () => <Icon><path d="m4 12 16-8-6 16-3-7-7-1Z" /></Icon>;
export const DownIcon = () => <Icon><path d="M12 5v14M6 13l6 6 6-6" /></Icon>;
