// Aparência: modo de cor e cores para daltonismo. Fica salva neste aparelho e é aplicada antes da página aparecer.
(function () {
  const CHAVE = "chamados-aparencia";
  const BARRA = { claro: "#ffffff", escuro: "#191d23", chiclete: "#fc3b7f", club: "#0131cd", magic: "#1e1238", jardim: "#2f5d3a", fliperama: "#ff6f3c", grafite: "#2b2d42", pomar: "#e8751a" };
  // Urgência sem depender de vermelho x verde: azul → índigo → âmbar → ferrugem (muda de matiz e de claridade)
  const DALT = { baixa: "#2e7bcf", media: "#5b4bb7", alta: "#c26a00", urgente: "#8a2a00" };
  let original = null;

  const ler = () => {
    try { const v = JSON.parse(localStorage.getItem(CHAVE) || "{}"); return { tema: v.tema && (v.tema === "auto" || v.tema in BARRA) ? v.tema : "auto", cores: v.cores || "normal" }; }
    catch { return { tema: "auto", cores: "normal" }; }
  };

  function aplicar(a) {
    const r = document.documentElement;
    if (a.tema === "auto") r.removeAttribute("data-tema"); else r.setAttribute("data-tema", a.tema);
    if (a.cores === "daltonismo") r.setAttribute("data-cores", "daltonismo"); else r.removeAttribute("data-cores");
    const escuro = matchMedia("(prefers-color-scheme: dark)").matches;
    const cor = BARRA[a.tema] || (escuro ? BARRA.escuro : BARRA.claro);
    document.querySelectorAll('meta[name="theme-color"]').forEach((m) => m.setAttribute("content", cor));
    paleta(a);
  }

  // troca as cores de urgência (vêm do config) quando o modo daltonismo está ligado
  function paleta(a = ler()) {
    if (!window.CH || !CH.importancia) return;
    if (!original) original = Object.fromEntries(Object.entries(CH.importancia).map(([k, v]) => [k, v.cor]));
    for (const k in CH.importancia) CH.importancia[k].cor = a.cores === "daltonismo" && DALT[k] ? DALT[k] : original[k];
  }

  function salvar(a) {
    try { localStorage.setItem(CHAVE, JSON.stringify(a)); } catch {}
    aplicar(a);
  }

  window.TEMA = { ler, salvar, paleta, DALT };
  aplicar(ler());
})();
