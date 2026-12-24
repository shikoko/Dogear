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
export const ImageIcon = () => (
  <Icon>
    <rect x="2" y="3" width="12" height="10" rx="1.5" />
    <path d="M2.5 11.5L6 8l2.5 2.5L10.5 9l3 2.5" />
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

export const CheckIcon = () => (
  <Icon>
    <path d="M3 8.5l3.2 3.2L13 5" />
  </Icon>
);
export const CopyIcon = () => (
  <Icon>
    <rect x="5.5" y="5.5" width="8" height="8" rx="1.5" />
    <path d="M10.5 3h-7a1 1 0 0 0-1 1v6.5" />
  </Icon>
);
export const FolderIcon = () => (
  <Icon>
    <path d="M2 4.5v8h12v-6.5H8L6.5 4.5z" />
  </Icon>
);
export const BinIcon = () => (
  <Icon>
    <path d="M3 4.5h10M6.5 4.5V3h3v1.5M4.5 4.5l.6 8.5h5.8l.6-8.5" />
  </Icon>
);
export const GearIcon = () => (
  <Icon>
    <circle cx="8" cy="8" r="2.2" />
    <path d="M8 1.8v2M8 12.2v2M1.8 8h2M12.2 8h2M3.6 3.6L5 5M11 11l1.4 1.4M12.4 3.6L11 5M5 11l-1.4 1.4" />
  </Icon>
);

/** Dogear's icon: a blue page with its corner folded over in yellow (src-tauri/icons/app-icon.svg). */
export const Mark = () => (
  <svg width="20" height="20" viewBox="0 0 1024 1024" aria-hidden="true">
    <path d="M232 32H560L896 368V904Q896 992 808 992H232Q144 992 144 904V120Q144 32 232 32Z" fill="#3a66c4" />
    <path d="M560 32L896 368H640Q560 368 560 288Z" fill="#ffc93c" />
  </svg>
);
