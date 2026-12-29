export const panelStyles = `
  [hidden]{display:none!important}
  .drawer[data-open=true]{z-index:2147481900}
  .drawer[data-expanded=true]{width:min(956px,calc(100vw - 30px));height:min(750px,calc(100dvh - 80px))}
  .drawer[data-expanded=true] .resize{display:none}
  .drawer[data-expanded=true]:not([data-settings=true]) .tabs{display:none}
  .header{gap:6px;padding-inline:12px}
  .drawer[data-expanded=false] .head-count,.drawer[data-expanded=false] .panel-footer[data-mode=cart] .footer-summary{display:none}
  .drawer[data-expanded=false] .panel-footer[data-mode=cart] .footer-total{display:flex;flex-wrap:wrap;align-items:baseline;gap:5px;margin-left:0;text-align:left}
  .drawer[data-expanded=false] .panel-footer .footer-total small:empty{display:none}
  .drawer[data-expanded=false] .panel-footer .footer-total span,.drawer[data-expanded=false] .panel-footer .footer-total small{font-size:11px}
  .drawer[data-expanded=false] .panel-footer[data-mode=cart]:has(.footer-total[hidden]):has(.clear[hidden]){display:none}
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
  .cart-pane .body{overscroll-behavior:contain;min-height:72px}
  .cart-toolbar,.legacy-footer{display:flex;justify-content:space-between;align-items:center;gap:8px;padding:10px 12px 4px;font-size:13px;font-weight:600}
  .legacy-footer{border-top:1px solid var(--line);margin-top:10px;padding-inline:2px}
  .drawer[data-expanded=true] .workspace:not([data-settings=true]){display:grid;grid-template-columns:minmax(0,1.07fr) minmax(0,1fr);grid-template-rows:minmax(0,1fr) minmax(105px,31%)}
  .drawer[data-expanded=true] .goal-pane{border-right:1px solid var(--line)}
  .drawer[data-expanded=true] .train-pane{grid-column:1/-1;border-top:1px solid var(--line)}
  .cart-row{border-bottom:1px solid color-mix(in srgb,var(--line) 43%,transparent);font-variant-numeric:tabular-nums}
  .cart-row:last-child{border-bottom:0}
  .cart-row[data-dragging=true]{z-index:1;border-radius:7px;background:color-mix(in srgb,var(--accent) 24%,var(--panel));box-shadow:0 5px 16px rgba(0,0,0,.28)}
  .cart-summary{display:grid;grid-template-columns:15px 34px minmax(0,1fr) fit-content(52%);align-items:center;gap:8px;min-height:57px;padding:6px 0}
  .cart-drag{height:40px;display:grid;place-items:center;cursor:grab;color:color-mix(in srgb,var(--muted) 58%,transparent);touch-action:none;user-select:none}
  .cart-drag:hover{color:var(--text)}.cart-drag:active{cursor:grabbing}
  .item-icon{position:relative;display:grid;place-items:center;width:34px;height:34px;background:var(--card);border-radius:7px}
  .item-icon svg{width:29px;height:29px}
  .item-icon:hover:not(:disabled){background:color-mix(in srgb,var(--card) 86%,white)}
  .item-icon:disabled,.item-name:disabled{cursor:default}
  .cart-row[data-starred=true] .item-icon::after{content:"★";position:absolute;bottom:-4px;right:-4px;color:var(--gold);font-size:12px;line-height:15px;width:15px;border-radius:50%;background:var(--panel)}
  .cart-identity,.cart-toggle{display:grid;align-content:center;gap:3px;min-width:0}
  .item-name{display:flex;align-items:baseline;gap:4px;min-width:0;text-align:left;font-weight:600;font-size:13px;line-height:18px}
  .cart-name,.owned{white-space:nowrap;text-overflow:ellipsis;overflow:hidden}
  .cart-level{color:var(--gold);flex:none;font-size:12px}
  .item-name:hover:not(:disabled){color:var(--gold)}
  .cart-toggle{grid-template-columns:minmax(0,1fr) 16px;column-gap:9px;align-items:center;min-height:44px;text-align:right;padding-left:2px}
  .cart-toggle svg{grid-column:2;grid-row:1/3;color:var(--muted)}
  .cart-toggle[aria-expanded=true] svg{transform:rotate(180deg)}
  .cart-toggle:hover :is(svg,.cart-total),.cart-toggle[aria-expanded=true] svg{color:var(--text)}
  .cart-total{font-size:14px;line-height:18px;color:#80dfc1;overflow-wrap:anywhere}
  .price,.owned{font-size:11.5px;line-height:16px;color:#a8b0c5}
  .price{grid-column:1;overflow-wrap:anywhere;color:var(--gold)}
  .cart-details{display:grid;gap:8px;background:color-mix(in srgb,var(--text) 4%,transparent);padding:10px;margin:0 0 8px;border-radius:8px;line-height:1.4;color:#b6bed0;font-size:12px}
  .detail-heading,.cart-inputs,.cart-actions,.row-controls,.threshold-wrap,.star{display:flex;align-items:center;min-width:0;gap:6px}
  .detail-heading,.cart-actions{flex-wrap:wrap;overflow-wrap:anywhere}
  .detail-heading{justify-content:space-between}
  .detail-heading:has(.cart-breakdown:empty):has(.unit-price[hidden]),.cart-breakdown:empty{display:none}
  .unit-price{color:var(--gold)}
  .projection{overflow-wrap:anywhere}
  .cart-inputs{display:grid;grid-template-columns:minmax(0,1fr) minmax(0,1.55fr);gap:10px}
  .cart-details :is(input,button){background:color-mix(in srgb,var(--text) 7%,transparent);height:30px;min-width:0;border-radius:5px;padding:0 8px}
  .cart-details input{width:100%;padding:0 3px;color:var(--text);text-align:center;font-weight:600}
  .row-controls{gap:0}
  .manual-label{margin-right:6px}
  .threshold-wrap,.manual-label{white-space:nowrap}
  .threshold-wrap .threshold,.row-controls .qty{width:0;flex:1}
  .cart-details :is(input,button):focus-visible{outline:2px solid #91a6ff;outline-offset:1px}
  .row-controls .qty{border-radius:0;color:var(--gold)}
  .row-controls .step{flex:none;width:25px;padding:0;font-size:15px;border-radius:5px 0 0 5px}
  .row-controls .step:last-child{border-radius:0 5px 5px 0}
  .row-controls .step:disabled{opacity:.45;cursor:default}
  .cart-details button:not(:disabled):hover{background:color-mix(in srgb,var(--accent) 70%,transparent);color:white}
  .cart-details .star{margin-right:auto}
  .star .icon{width:13px;height:13px}
  .star[data-active=true]{color:var(--gold)}
  .cart-actions .delete{color:#f2aaaa;background:transparent}
  .cart-actions .manual-done{color:#8be4c7}
  .cart-toggle:focus-visible{outline:2px solid #91a6ff;outline-offset:1px}
  .drawer[data-expanded=false] .cart-toolbar span{font-size:12px;font-weight:400;color:#a8b0c5}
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
    .cart-details :is(input,button){min-height:36px}
    .cart-details input{font-size:16px}
    .row-controls .step{width:31px}
    .add-manual,.tab{min-height:36px}
  }
  @container(max-width:340px){
    .cart-summary{gap:6px;grid-template-columns:14px 34px minmax(0,1fr) fit-content(51%)}
    .cart-toggle{column-gap:5px}
    .cart-details{padding:8px}
    .cart-inputs{gap:7px}
    .cart-actions{gap:4px}
    .cart-actions button{padding-inline:6px}
  }
`;
