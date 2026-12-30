(()=>{const root=document.querySelector('#yai-brief');if(!root)return;
const [model,issue,delivery,note]=root.querySelectorAll('input,select,textarea'),status=root.querySelector('output');
function update(){note.value='สวัสดีครับ ขอประเมินงานซ่อม '+(model.value.trim()||model.placeholder.split(' เช่น ')[0])+' อาการ'+issue.value+' '+delivery.value+' ขอทราบแนวทางตรวจ ราคาประเมิน ระยะเวลา และประกันก่อนซ่อมครับ';status.textContent=''}
for(const el of [model,issue,delivery])el.addEventListener('input',update);
note.addEventListener('input',()=>status.textContent='');
root.querySelector('button').onclick=async()=>{try{await navigator.clipboard.writeText(note.value);status.textContent='คัดลอกแล้ว เปิด LINE แล้ววางข้อความในแชตได้เลย'}catch{note.focus();note.select();status.textContent='เลือกข้อความไว้แล้ว กดคัดลอกแล้วนำไปวางใน LINE'}};update();root.hidden=false})()