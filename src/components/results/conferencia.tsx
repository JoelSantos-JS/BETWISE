"use client";

import { useEffect, useState, type ComponentType } from "react";

/**
 * A conferência automática começa 3 s depois de abrir: o código dela não precisa segurar a primeira tela.
 * Se o código não chegar (internet caiu na hora), tenta de novo até conseguir: a conferência não pode ficar parada.
 */
export function Conferencia() {
  const [Runner, setRunner] = useState<ComponentType | null>(null);
  useEffect(() => {
    let active = true, timer = 0;
    const load = () => {
      import("./auto-settle-runner").then(m => { if (active) setRunner(() => m.AutoSettleRunner); })
        .catch(() => { if (active) timer = window.setTimeout(load, 5_000); });
    };
    load();
    return () => { active = false; window.clearTimeout(timer); };
  }, []);
  return Runner ? <Runner /> : null;
}
