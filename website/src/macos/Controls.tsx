import { createContext, useContext, type ReactNode } from "react";

export const CloseWindow = createContext<(()=>void)|undefined>(undefined);
export function WindowLights() {
  const close=useContext(CloseWindow);
  return (
    <span className="lights" aria-hidden={close?undefined:true}>
      <i>{close && <button aria-label="Close Window" title="Close Window" onClick={close}/>}</i>
      <i />
      <i />
    </span>
  );
}
export function IconButton({
  name,
  onClick,
  children,
  disabled = false,
}: {
  name: string;
  onClick: () => void;
  children: ReactNode;
  disabled?: boolean;
}) {
  return (
    <button
      className="chrome-button"
      title={name}
      aria-label={name}
      disabled={disabled}
      onClick={onClick}
    >
      {children}
    </button>
  );
}
