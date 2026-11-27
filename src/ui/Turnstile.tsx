import { useEffect, useRef } from "react";

type Widget = {
  render: (element: HTMLElement, options: Record<string, unknown>) => string;
  remove: (id: string) => void;
};
const endpoint =
  "https://challenges.cloudflare.com/turnstile/v0/api.js?render=explicit";

let loading: Promise<Widget> | undefined;
function loadWidget() {
  loading ??= new Promise<Widget>((resolve, reject) => {
    const host = window as Window & { turnstile?: Widget };
    if (host.turnstile) {
      resolve(host.turnstile);
      return;
    }
    const script = document.createElement("script");
    script.src = endpoint;
    script.async = true;
    script.onload = () =>
      host.turnstile
        ? resolve(host.turnstile)
        : reject(new Error("Unavailable"));
    script.onerror = () => reject(new Error("Unavailable"));
    document.head.appendChild(script);
  });
  return loading;
}

export function Turnstile({
  siteKey,
  onToken,
  onError,
}: {
  siteKey: string;
  onToken: (token: string) => void;
  onError: () => void;
}) {
  const element = useRef<HTMLDivElement>(null);
  const callbacks = useRef({ onToken, onError });
  useEffect(() => {
    callbacks.current = { onToken, onError };
  }, [onToken, onError]);
  useEffect(() => {
    let disposed = false;
    let remove: (() => void) | undefined;
    void loadWidget()
      .then((widget) => {
        if (disposed || !element.current) return;
        const id = widget.render(element.current, {
          sitekey: siteKey,
          action: "jirani_session",
          callback: (token: string) => callbacks.current.onToken(token),
          "error-callback": () => callbacks.current.onError(),
          size: "flexible",
          theme: "auto",
          appearance: "interaction-only",
        });
        remove = () => widget.remove(id);
      })
      .catch(() => {
        if (!disposed) callbacks.current.onError();
      });
    return () => {
      disposed = true;
      remove?.();
    };
  }, [siteKey]);
  return <div ref={element} aria-label="Live AI verification" />;
}
