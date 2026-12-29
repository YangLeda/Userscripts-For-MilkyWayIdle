export const panelStyles = `
  [hidden]{display:none!important}
  .drawer[data-open=true]{z-index:2147481900}
  .drawer[data-expanded=true]{width:min(956px,calc(100vw - 30px));height:min(750px,calc(100dvh - 80px))}
  .drawer[data-expanded=true] .resize{display:none}
  .drawer[data-expanded=true]:not([data-settings=true]) .tabs{display:none}
  .header{gap:6px;padding-inline:12px}
  .title{flex:1;min-width:0;overflow-wrap:anywhere}
  .pin,.close,.expand,.settings-toggle,.add-manual,.manual-done,.legacy-footer button{border-radius:6px;min-height:30px;padding:5px 8px;color:var(--text);font-size:12px;background:color-mix(in srgb,var(--text) 8%,transparent)}
  .pin{color:var(--muted);padding-inline:5px}.pin svg,.settings-toggle svg{width:16px;height:16px;vertical-align:middle}
  .pin[aria-pressed=true],.settings-toggle[aria-pressed=true]{color:var(--gold)}
  .close{font-size:18px;margin-left:0;padding:2px;background:none}
  .add-manual{color:#fff;background:var(--accent);font-weight:600}
  .expand:hover,.add-manual:hover,.pin:hover,.settings-toggle:hover,.manual-done:hover{background:color-mix(in srgb,var(--accent) 75%,white)}
  .workspace{min-height:0;flex:1 1 auto;display:flex;flex-direction:column;font-size:13px}
  .goal-pane,.train-pane,.settings-pane{overflow:auto;overscroll-behavior:contain;min-width:0;min-height:0;padding:10px 12px 12px;flex:1 1 auto}
  .cart-pane{display:flex;min-width:0;min-height:0;flex:1 1 auto;flex-direction:column;overflow:auto;overscroll-behavior:contain;container-type:inline-size}
  .cart-pane .body{overscroll-behavior:contain;min-height:96px}
  .cart-toolbar,.legacy-footer{display:flex;justify-content:space-between;align-items:center;gap:8px;padding:10px 12px 4px;font-size:13px;font-weight:600}
  .legacy-footer{border-top:1px solid var(--line);margin-top:10px;padding-inline:2px}
  .drawer[data-expanded=true] .workspace:not([data-settings=true]){display:grid;grid-template-columns:minmax(0,1.07fr) minmax(0,1fr);grid-template-rows:minmax(0,1fr) minmax(105px,31%)}
  .drawer[data-expanded=true] .goal-pane{border-right:1px solid var(--line)}
  .drawer[data-expanded=true] .train-pane{grid-column:1/-1;border-top:1px solid var(--line)}
  .cart-row{grid-template-columns:17px 21px 34px minmax(0,1fr) auto 22px;column-gap:5px;row-gap:4px;padding:8px 0}
  .cart-row .item-icon{width:34px;height:34px;grid-row:1/span 2}
  .cart-row .item-icon svg{width:29px;height:29px}
  .cart-row .star,.cart-row .cart-drag,.cart-row .delete{width:100%}
  .cart-row .row-bottom{flex-wrap:wrap;white-space:normal;column-gap:9px;row-gap:4px;overflow-wrap:anywhere}
  .cart-row .item-name{font-size:13px;white-space:normal;overflow-wrap:anywhere}
  .cart-row .qty{width:60px;font-size:12px}
  .cart-row .step{width:23px}
  .cart-row .threshold{width:50px;font-size:12px}
  .cart-row .row-controls{align-items:center}
  .cart-row .manual-label{font-size:10.5px;color:var(--muted);padding-inline-start:5px}
  .cart-row .cart-total{grid-row:1;grid-column:5;justify-self:end;color:#7edbbd;font-size:14px;font-weight:700;overflow-wrap:anywhere;max-width:100%}
  .cart-row .cart-breakdown,.cart-row .projection{font-size:11px;color:var(--muted);line-height:1.6;overflow-wrap:anywhere}
  .cart-row .projection{grid-column:1/-1}
  .cart-row .manual-done{min-height:26px;padding:3px 6px;font-size:11px}
  .cart-row .cart-details{grid-column:1/-1;display:flex;flex-wrap:wrap;align-items:center;gap:6px;justify-content:space-between}
  .cart-row .cart-details>*{margin:0}
  .cart-row .cart-details .row-controls{margin-left:auto}
  .panel-footer{padding:8px 12px;flex-wrap:wrap;min-height:0;gap:6px}
  .panel-footer .clear{padding:6px 10px}
  .footer-summary{font-size:12px;color:var(--text);overflow-wrap:anywhere;max-width:45%}
  .footer-total{margin-left:auto;text-align:right}
  @media(max-width:760px){
    .drawer{height:min(68%,600px);height:min(68dvh,600px);max-height:90dvh}
    .drawer[data-tall=true]{height:90dvh}
    .drawer[data-market=true]:not([data-tall=true]){height:40dvh}
    .header{gap:4px}.header .head-count{display:none}
    .tab{font-size:11px}.title{font-size:13px}
    .tabs{margin-inline:8px}
    .panel-footer{padding-block:6px}
  }
  @media(max-height:500px){.drawer{min-height:0;max-height:95dvh}.drawer[data-expanded=true]{top:10px;height:95dvh}}
  @media(pointer:coarse){
    .cart-row .qty,.cart-row .threshold{font-size:16px;min-height:36px}
    .cart-row .step{width:34px;min-height:36px}
    .cart-row{row-gap:7px}
    .add-manual,.tab{min-height:36px}
  }
  @container(max-width:335px){
    .cart-row .row-bottom{grid-column:3/7}
    .cart-row .item-icon{grid-row:1}
    .cart-row .cart-total{font-size:12px}
    .cart-row .cart-details{gap:4px}
  }
`;
