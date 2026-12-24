import type { ReactNode } from "react";

function Icon({ children }: { children: ReactNode }) {
  return (
    <svg
      className="icon"
      width="16"
      height="16"
      viewBox="0 0 16 16"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.5"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
    >
      {children}
    </svg>
  );
}

export const PauseIcon = () => (
  <Icon>
    <path d="M5.5 3.5v9M10.5 3.5v9" />
  </Icon>
);
export const PlayIcon = () => (
  <Icon>
    <path d="M5 3.2v9.6L12.6 8z" fill="currentColor" />
  </Icon>
);
export const PlusIcon = () => (
  <Icon>
    <path d="M8 3v10M3 8h10" />
  </Icon>
);
export const CrossIcon = () => (
  <Icon>
    <path d="M4 4l8 8M12 4l-8 8" />
  </Icon>
);
export const MinimizeIcon = () => (
  <Icon>
    <path d="M3.5 8h9" />
  </Icon>
);
export const MaximizeIcon = () => (
  <Icon>
    <rect x="3.5" y="3.5" width="9" height="9" rx="1" />
  </Icon>
);
export const RestoreIcon = () => (
  <Icon>
    <path d="M5.5 5.5v-2h7v7h-2" />
    <rect x="3.5" y="5.5" width="7" height="7" rx="1" />
  </Icon>
);

/** Dogear's icon: a blue page with its corner folded over in yellow (src-tauri/icons/app-icon.svg). */
export const Mark = () => (
  <svg width="20" height="20" viewBox="0 0 1024 1024" aria-hidden="true">
    <path d="M232 32H560L896 368V904Q896 992 808 992H232Q144 992 144 904V120Q144 32 232 32Z" fill="#3a66c4" />
    <path d="M560 32L896 368H640Q560 368 560 288Z" fill="#ffc93c" />
  </svg>
);
