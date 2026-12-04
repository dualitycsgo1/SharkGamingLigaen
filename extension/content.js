let sending=false;
async function send(){if(sending)return;sending=true;try{const payload=extractDraft(document,location.href);if(payload)await chrome.runtime.sendMessage({type:'draft',payload});}catch{/* Extension reload or offline server; retry next heartbeat. */}finally{sending=false;}}
setInterval(send,2000);send();
