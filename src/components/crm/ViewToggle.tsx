"use client";

interface OpcaoToggle {
  valor: string;
  label: string;
  /** Ícone opcional (SVG de 16px), usado na variante "segmentado". */
  icone?: React.ReactNode;
}

interface ViewToggleProps {
  opcoes: OpcaoToggle[];
  valor: string;
  onChange: (v: string) => void;
  /** "botoes" (padrão): dois botões. "segmentado": trilho com indicador deslizante. */
  variante?: "botoes" | "segmentado";
}

export function ViewToggle({ opcoes, valor, onChange, variante = "botoes" }: ViewToggleProps) {
  if (variante === "segmentado") {
    const indice = Math.max(0, opcoes.findIndex((o) => o.valor === valor));
    return (
      <div
        role="tablist"
        className="relative grid w-full rounded-xl bg-gray-200/70 p-1 sm:inline-grid sm:w-auto"
        style={{ gridTemplateColumns: `repeat(${opcoes.length}, minmax(0, 1fr))` }}
      >
        {/* Indicador branco que desliza até a opção ativa. */}
        <span
          aria-hidden="true"
          className="absolute inset-y-1 left-1 rounded-lg bg-white shadow-sm ring-1 ring-black/5 transition-transform duration-200 ease-out motion-reduce:transition-none"
          style={{
            width: `calc((100% - 0.5rem) / ${opcoes.length})`,
            transform: `translateX(${indice * 100}%)`,
          }}
        />
        {opcoes.map((opcao) => {
          const ativo = valor === opcao.valor;
          return (
            <button
              key={opcao.valor}
              type="button"
              role="tab"
              aria-selected={ativo}
              onClick={() => onChange(opcao.valor)}
              className={`relative z-10 inline-flex h-9 items-center justify-center gap-2 whitespace-nowrap rounded-lg px-4 text-sm font-medium transition-colors focus:outline-none focus-visible:ring-2 focus-visible:ring-primary-500 ${
                ativo ? "text-gray-900" : "text-gray-500 hover:text-gray-800"
              }`}
            >
              {opcao.icone && (
                <span className={ativo ? "text-primary-600" : "text-gray-400"}>{opcao.icone}</span>
              )}
              {opcao.label}
            </button>
          );
        })}
      </div>
    );
  }

  return (
    <div className="flex w-full items-center gap-2 sm:w-auto">
      {opcoes.map((opcao) => (
        <button
          key={opcao.valor}
          type="button"
          onClick={() => onChange(opcao.valor)}
          className={`${valor === opcao.valor ? "btn-primary" : "btn-secondary"} flex-1 whitespace-nowrap sm:flex-none`}
        >
          {opcao.label}
        </button>
      ))}
    </div>
  );
}
