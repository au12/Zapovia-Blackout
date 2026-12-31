/** Housing Department stationery. Flat paper, ink and stamps. System fonts only. */
export const CSS = `
#ui{--paper:#e7dcc0;--paper2:#d9cba8;--ink:#2a251d;--soft:#5d5442;--red:#a32a1b;--green:#2f5d3a;--type:"Courier New",Courier,"Liberation Mono",monospace;--form:"Arial Narrow","Helvetica Neue",Arial,"Liberation Sans Narrow",sans-serif;font:16px/1.35 var(--form);color:var(--ink);user-select:none;-webkit-user-select:none}
#ui>.zb-hud{position:absolute;inset:0;pointer-events:none}
#ui [hidden]{display:none!important}
.zb-slip{background:var(--paper);border:1px solid var(--soft);padding:8px 12px;box-shadow:2px 3px 0 rgba(0,0,0,.45)}
.zb-cap{font-size:12px;letter-spacing:.09em;text-transform:uppercase;color:var(--soft);font-weight:700}
.zb-job{position:absolute;left:16px;top:16px;width:min(330px,38vw)}
.zb-job b{display:block;font:700 18px/1.25 var(--type)}
.zb-job i{display:block;font:italic 14px/1.3 var(--form);color:var(--soft);margin-top:3px}
.zb-bar{height:8px;border:1px solid var(--ink);margin-top:6px}.zb-bar>span{display:block;height:100%;background:var(--green);width:0}
.zb-meters{position:absolute;right:16px;top:16px;display:flex;gap:10px;align-items:stretch}
.zb-volts{width:196px}.zb-volts b{font:700 28px/1 var(--type)}
.zb-scale{display:grid;grid-template-columns:repeat(4,1fr);gap:3px;margin-top:5px}
.zb-scale span{border:1px solid var(--ink);height:11px}.zb-scale span.on{background:var(--ink)}
.zb-scale em{font:700 11px/1.1 var(--form);text-align:center;color:var(--soft)}.zb-scale em.ok{color:var(--green)}
.zb-anger{width:176px}.zb-steps{display:flex;gap:4px;align-items:flex-end;height:34px;margin:3px 0}
.zb-steps span{flex:1;border:1px solid var(--ink)}.zb-steps span:nth-child(1){height:30%}.zb-steps span:nth-child(2){height:47%}.zb-steps span:nth-child(3){height:64%}.zb-steps span:nth-child(4){height:82%}.zb-steps span:nth-child(5){height:100%}
.zb-steps span.on{background:#c9962e}.zb-anger[data-n="3"] .on{background:#c56a22}.zb-anger[data-n="4"] .on,.zb-anger[data-n="5"] .on{background:var(--red)}
.zb-anger b{font:700 15px/1.1 var(--type)}
.zb-keys{position:absolute;left:16px;bottom:16px;display:flex;flex-direction:column;gap:5px;align-items:flex-start}
.zb-key{background:var(--paper);border:1px solid var(--soft);padding:3px 9px 3px 4px;font-size:15px;transition:opacity .8s}.zb-key.done{opacity:0}
.zb-key kbd,.zb-list kbd{display:inline-block;font:700 13px/1.3 var(--type);border:1px solid var(--ink);background:#f5eed9;padding:1px 6px;margin-right:4px;min-width:12px;text-align:center}
.zb-dot{position:absolute;left:0;top:0;width:8px;height:8px;margin:-4px;border-radius:50%;background:#f5eed9;border:1.5px solid #1a1712;box-sizing:border-box}
.zb-mark{position:absolute;left:0;top:0}.zb-mark i{position:absolute;width:30px;height:30px;left:-15px;top:-15px;border:2px dashed #f5eed9;box-sizing:border-box}
.zb-mark.ready i{border:3px solid #e8b93c}.zb-mark span{position:absolute;left:21px;top:-13px;white-space:nowrap;background:var(--paper);border:1px solid var(--soft);padding:1px 7px;font:700 14px/1.5 var(--form)}
.zb-mark.flip span{left:auto;right:21px}
.zb-say{position:absolute;left:50%;bottom:24px;transform:translateX(-50%);width:max-content;max-width:min(720px,52vw);text-align:center;background:#1a1712;color:#f5eed9;padding:8px 20px 10px;border-left:6px solid #c9962e}
.zb-say.hero{border-color:#7f9b86}.zb-say.officer{border-color:#6e8fb5}
.zb-say small{display:block;font:700 12px/1.3 var(--form);letter-spacing:.08em;text-transform:uppercase;color:#cbbf9f}
.zb-say b{display:block;font:700 28px/1.15 var(--form)}.zb-say.heard b{font-size:34px;color:#f1cf6b;font-style:italic}
.zb-say p{margin:5px 0 0;font:16px/1.3 var(--form);color:#f5eed9}.zb-say p u{text-decoration:none;color:#cbbf9f}
.zb-up{position:absolute;left:50%;top:26%;transform:translate(-50%,-50%);text-align:center;font:700 24px/1.3 var(--type)}
.zb-up kbd{display:inline-block;border:2px solid var(--ink);padding:1px 12px;background:#f5eed9;font:inherit}.zb-up kbd.now{background:#e8b93c}
.zb-refuse{position:absolute;left:18px;top:122px;transform:rotate(-1.2deg);width:min(330px,38vw);border-top:7px solid var(--red)}
.zb-refuse b{display:block;font:700 21px/1.2 var(--type);color:var(--red);margin:2px 0}
.zb-alert{position:absolute;left:50%;top:22%;transform:translateX(-50%);background:var(--red);color:#fff6e4;border:0;padding:8px 22px;text-align:center;font:700 26px/1.2 var(--form)}
.zb-alert.good{background:var(--green)}.zb-alert small{display:block;font-size:16px;font-weight:400}.zb-alert .zb-bar{border-color:#fff6e4}.zb-alert .zb-bar span{background:#fff6e4}
.zb-phone{position:absolute;left:50%;top:14px;transform:translateX(-50%);background:#1a1712;color:#f5eed9;font:700 14px/1.6 var(--type);padding:0 10px}
#ui>.zb-screen{position:absolute;inset:0;overflow:auto;display:grid;padding:20px;box-sizing:border-box;background:rgba(20,18,15,.62)}
.zb-form{margin:auto;width:min(860px,100%);box-sizing:border-box;background:var(--paper);border:1px solid var(--soft);padding:22px 28px 16px;box-shadow:5px 6px 0 rgba(0,0,0,.5);position:relative}
.zb-form.small{width:min(560px,100%)}
.zb-head{display:flex;justify-content:space-between;gap:20px;border-bottom:3px double var(--ink);padding-bottom:7px;font-size:14px}
.zb-form h1{font:700 44px/1 var(--form);letter-spacing:-.01em;margin:14px 0 10px;text-transform:uppercase}
.zb-form h2{font:700 28px/1.1 var(--form);margin:12px 0 8px}
.zb-cols{display:grid;grid-template-columns:1.15fr 1fr;gap:28px}
.zb-field{border-bottom:1px solid var(--soft);padding:5px 0 3px;font:700 16px/1.3 var(--type)}.zb-field .zb-cap{display:block;font-family:var(--form)}
.zb-list{margin:0;padding:0;list-style:none;font-size:16px}.zb-list li{padding:4px 0;border-bottom:1px solid var(--paper2)}
.zb-btns{display:flex;flex-wrap:wrap;gap:9px;margin:16px 0 8px}
.zb-btns button{font:700 17px/1.2 var(--form);color:var(--ink);background:var(--paper2);border:2px solid var(--ink);padding:9px 16px;cursor:pointer;min-height:42px;border-radius:0}
.zb-btns button:hover{background:#cdbb8e}.zb-btns button.go{background:var(--ink);color:#f5eed9}.zb-btns button.go:hover{background:#4a4030}
.zb-form :focus-visible{outline:3px solid #b57a12;outline-offset:2px}
.zb-foot{font-size:13px;color:var(--soft);margin:4px 0 0}.zb-foot a{color:inherit}
.zb-set{display:grid;grid-template-columns:auto 1fr;gap:9px 18px;align-items:center;border-top:1px solid var(--soft);margin-top:12px;padding-top:12px;font-size:16px}
.zb-set input[type=range]{width:100%;accent-color:var(--ink);height:24px}.zb-set input[type=checkbox]{width:21px;height:21px;accent-color:var(--ink);margin:0}.zb-set select{font:16px var(--form);padding:5px;background:#f5eed9;border:1px solid var(--ink);color:var(--ink);border-radius:0}
.zb-bill{width:100%;border-collapse:collapse;font:15px/1.3 var(--type);margin-top:16px}.zb-bill td{border-bottom:1px solid var(--paper2);padding:4px 0;vertical-align:top}.zb-bill td:last-child{text-align:right;white-space:nowrap;padding-left:14px}.zb-bill tr:last-child td{border-top:2px solid var(--ink);border-bottom:0;font-weight:700}
.zb-stamp{position:absolute;right:26px;top:66px;transform:rotate(-9deg);border:4px solid var(--red);color:var(--red);font:700 28px/1.1 var(--form);padding:6px 14px;text-align:center;text-transform:uppercase;animation:zb-stamp .28s .5s ease-in both}
.zb-stamp.pass{border-color:var(--green);color:var(--green)}.zb-stamp small{display:block;font-size:12px;letter-spacing:.08em}
@keyframes zb-stamp{from{opacity:0;transform:rotate(-9deg) scale(2)}to{opacity:1;transform:rotate(-9deg)}}
.zb-calm .zb-stamp{animation:none}.zb-calm .zb-key{transition:none}
@media(min-height:950px) and (min-width:1600px){#ui .zb-hud{zoom:1.3}#ui>.zb-screen{zoom:1.25}}
@media(max-width:900px){.zb-meters{gap:6px}.zb-volts{width:150px}.zb-anger{width:130px}}
@media(max-height:640px){
.zb-alert{top:10px;font-size:20px;padding:5px 14px;max-width:300px}.zb-alert small{font-size:14px}
.zb-slip{padding:5px 9px}.zb-job{left:10px;top:10px;width:270px}.zb-job b{font-size:16px}.zb-job i{font-size:13px}
.zb-meters{right:10px;top:10px;gap:6px}.zb-volts{width:146px}.zb-volts b{font-size:20px}.zb-anger{width:112px}.zb-steps{height:20px}.zb-anger b{font-size:13px}
.zb-keys{left:10px;bottom:10px;gap:4px}.zb-key{font-size:13px;padding:2px 7px 2px 3px}.zb-refuse{left:11px;top:92px;width:270px}.zb-refuse b{font-size:17px}
.zb-say{left:61%;max-width:48vw;bottom:8px;padding:4px 14px 6px}.zb-say b{font-size:21px}.zb-say.heard b{font-size:24px}.zb-say p{font-size:15px;margin-top:2px}
}
@media(max-height:520px){
.zb-slip{padding:4px 8px}.zb-job{left:8px;top:8px;width:32vw}.zb-job b{font-size:14px}.zb-job i{display:none}.zb-meters{right:8px;top:8px}.zb-volts{width:140px}.zb-volts b{font-size:19px}.zb-anger{width:120px}.zb-steps{height:19px}.zb-anger b{font-size:13px}
.zb-keys{left:8px;bottom:92px;gap:3px}.zb-key{font-size:13px;padding:1px 6px 1px 2px}.zb-say{bottom:8px;padding:4px 14px 6px;max-width:48vw}.zb-say b{font-size:20px}.zb-say.heard b{font-size:23px}.zb-say p{font-size:15px;margin-top:2px}
.zb-refuse{left:9px;top:62px;width:32vw}.zb-refuse b{font-size:16px}.zb-alert{font-size:19px;padding:5px 14px}.zb-up{font-size:18px}
#ui>.zb-screen{padding:8px}.zb-form{padding:10px 16px 8px}.zb-form h1{font-size:28px;margin:7px 0 3px}.zb-form h2{font-size:21px;margin:6px 0 3px}.zb-field{font-size:14px;padding:2px 0 1px}.zb-list,.zb-set{font-size:14px}.zb-list li{padding:2px 0}.zb-btns{margin:8px 0 4px}.zb-stamp{font-size:20px;top:42px;right:16px}.zb-bill{font-size:13px;margin-top:8px}.zb-bill td{padding:2px 0}.zb-form p{margin:5px 0}
}`;
