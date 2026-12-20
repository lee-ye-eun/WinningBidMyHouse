/* 인식하는 동안 화면이 멈추지 않도록 따로 돌린다. */
importScripts("card-templates.js", "vision.js");
onmessage = e => {
  try { postMessage({ result: CardVision.recognize(e.data) }); }
  catch (err) { postMessage({ error: String(err && err.message || err) }); }
};
