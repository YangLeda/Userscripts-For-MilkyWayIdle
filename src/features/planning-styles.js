export const planningStyles = `
.up-panel{display:flex;flex-direction:column;min-width:0;gap:7px;font-size:13px;container-type:inline-size;color:var(--text)}
.up-panel .up-line,.up-panel .up-buttons,.up-panel .up-caption,.up-panel .up-edit label,.up-panel .up-target,.up-panel .up-material,.up-panel .up-stop,.up-panel .up-route{display:flex;align-items:center;gap:6px;min-width:0}
.up-panel .up-line,.up-panel .up-route{flex-wrap:wrap}.up-panel .up-line{justify-content:space-between}
.up-panel .up-heading{gap:8px;min-height:31px}
.up-panel .up-heading strong{font-size:14px}
.up-panel small,.up-panel .up-target span,.up-panel .up-empty{color:var(--muted);font-size:12px;display:block;line-height:1.45}
.up-panel .up-empty{margin:12px 0}
.up-panel input,.up-panel select,.up-panel button{border:1px solid var(--line);background:var(--card);color:var(--text);font:inherit;border-radius:6px;min-width:0;max-width:100%;padding:5px 7px;min-height:30px}
.up-panel button,.up-panel select,.up-panel summary,.up-panel .up-caption{cursor:pointer}
.up-panel button:hover:not(:disabled),.up-panel select:hover{border-color:var(--gold)}
.up-panel button:disabled{opacity:.45;cursor:default}
.up-panel button[data-action=start],.up-panel button[data-action=resume],.up-panel button.up-main,.up-panel button[data-action=craft]{background:var(--accent);color:white;border-color:transparent;font-weight:600}
.up-panel input[type=number]{width:77px;text-align:right;font-variant-numeric:tabular-nums}
.up-panel input[type=checkbox]{flex:none;min-height:auto;margin:0;accent-color:var(--accent);width:16px;height:16px}
.up-panel .up-default[hidden]{display:none}
.up-panel .up-room{flex:1;min-width:100px}
.up-panel .up-edit{padding:10px;border:1px solid var(--line);border-radius:8px;background:var(--card)}
.up-panel .up-edit .up-line+.up-line{margin-top:8px}
.up-panel .up-caption{flex:1;min-width:115px;font-weight:600}
.up-panel .up-caption span,.up-panel .up-material span,.up-panel .up-stop span{min-width:0;overflow-wrap:anywhere}
.up-panel .up-caption small,.up-panel .up-stop small{font-weight:400;margin-top:2px}
.up-panel .up-goal{padding:11px 0;border-bottom:1px solid var(--line)}
.up-panel .up-goal:first-child{padding-top:0}
.up-panel .up-goal[data-paused=true] .up-caption span{color:var(--muted);font-weight:400}
.up-panel .up-icon,.up-panel .up-initial{display:inline-grid;place-items:center;flex:none;width:29px;height:29px;vertical-align:middle}
.up-panel .up-initial{border-radius:6px;color:var(--gold);background:var(--card)}
.up-panel .up-tools{margin-top:7px}
.up-panel .up-tools button{font-size:16px;min-width:30px;line-height:1}
.up-panel .up-tools [data-action=remove]:hover{color:#ff9f98}
.up-panel .up-tools select{font-size:12px}
.up-panel summary{font-size:12px;color:var(--gold);padding-top:7px}
.up-panel .up-material{margin-top:6px;background:var(--card);border-radius:6px;padding:7px}
.up-panel .up-material select,.up-panel .up-balance{margin-inline-start:auto;font-size:12px;flex:none}
.up-panel .up-balance{color:var(--gold)}
.up-panel [role=alert]:not(:empty){color:#ffbd96;margin-top:6px}
.up-panel .up-stop{background:var(--card);max-width:100%;padding:7px 10px;border-radius:7px;font-size:12px}
.up-panel .up-stop b{font-size:12px;color:var(--gold)}
.up-panel .up-stop[data-current=true]{box-shadow:inset 0 0 0 1px var(--gold)}
.up-panel .up-stop .up-icon{width:24px;height:24px}
@container (max-width:320px){
 .up-panel .up-target{flex-direction:column;align-items:flex-end;gap:1px}
 .up-panel .up-route{display:grid;grid-template-columns:minmax(0,1fr)}
 .up-panel input[type=number]{width:70px}
}
@media(pointer:coarse){.up-panel input[type=number]{font-size:16px}.up-panel select,.up-panel button,.up-panel input[type=number]{min-height:36px}.up-panel .up-tools button{min-width:36px}.up-panel summary{padding-block:8px}}
`;
