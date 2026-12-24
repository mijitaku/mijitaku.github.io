const $=id=>document.getElementById(id);
let enabled=false,selected=[],urls=[],revision='',receipts=[],previewed=false,busy=false,availabilityReason='ログイン状態を確認できていません。GitHubでログインしてください。';
const message=s=>$('status').textContent=s;
function reservationError(text){message(text);$('reservation-error').textContent=text;$('reservation-error').hidden=false;$('reservation-error').scrollIntoView({block:'center',behavior:'smooth'});}
function clearReservationError(){$('reservation-error').textContent='';$('reservation-error').hidden=true;}
function publicationDate(value){
 const match=/^(\d{4})-(\d{2})-(\d{2})T(\d{2}):(\d{2})(?::(\d{2})(?:\.(\d{1,3}))?)?$/.exec(value);
 if(!match)throw Error('公開日時を入力してください（日本時間）。');
 const [,y,m,d,h,min,s='0',fraction='0']=match;
 const parts=[+y,+m-1,+d,+h,+min,+s],ms=Number(fraction.padEnd(3,'0'));
 const utc=new Date(Date.UTC(...parts,ms));
 if(utc.getUTCFullYear()!==parts[0]||utc.getUTCMonth()!==parts[1]||utc.getUTCDate()!==parts[2]||utc.getUTCHours()!==parts[3]||utc.getUTCMinutes()!==parts[4]||utc.getUTCSeconds()!==parts[5])throw Error('公開日時を確認してください。');
 const when=new Date(+utc-9*60*60*1000);
 if(+when<=Date.now())throw Error('公開日時を現在より後にしてください。号の年月とは別に指定できます。');
 return when;
}
async function api(path,body){const r=await fetch(path,{method:body?'POST':'GET',headers:body?{'Content-Type':'application/json'}:{},body:body?JSON.stringify(body):undefined});const data=await r.json();if(!r.ok)throw Error(data.error||'通信に失敗しました');return data;}
function invalidate(){clearReservationError();urls.forEach(URL.revokeObjectURL);urls=[];selected=[];receipts=[];revision='';previewed=false;$('viewer').hidden=true;$('viewer').srcdoc='';$('reserve').disabled=true;}
$('files').onchange=invalidate;
$('month').onchange=()=>{invalidate();const [y,m]=$('month').value.split('-').map(Number);if(y&&m)$('date').value=`${y}-${String(m).padStart(2,'0')}-${new Date(Date.UTC(y,m,0)).getUTCDate()}T00:00`;};
function lock(value){busy=value;for(const id of ['files','month','date','preview','save','reserve'])$(id).disabled=value;$('reserve').disabled=value||!previewed;}
$('preview').onclick=async()=>{invalidate();lock(true);try{
 if(!/^20\d\d-(0[1-9]|1[0-2])$/.test($('month').value))throw Error('号の年月を指定してください');
 const files=Array.from($('files').files);if(!files.length||files.length>300)throw Error('1〜300ページを選んでください');
 const numbered=files.map(file=>{const m=file.name.match(/^p-(\d+)\.webp$/i);if(!m)throw Error('ファイル名は p-01.webp の形式にしてください');return {file,n:Number(m[1])};}).sort((a,b)=>a.n-b.n);
 if(numbered.some((x,i)=>x.n!==i+1))throw Error('ページ番号の重複または抜けがあります');
 if(files.some(f=>f.size>10*1024*1024)||files.reduce((n,f)=>n+f.size,0)>150*1024*1024)throw Error('画像の容量上限を超えています');
 for(const {file} of numbered){const url=URL.createObjectURL(file);urls.push(url);const image=new Image();image.src=url;await image.decode();}
 selected=numbered.map(x=>x.file);revision=crypto.randomUUID().replaceAll('-','');
 const template=await (await fetch('/preview.html')).text();
 const [year,month]=$('month').value.split('-').map(Number);
 const cfg={site:{title:'月刊身仕度'},issues:[{id:$('month').value,label:`${year}年${month}月号`,pages:selected.length,latest:true}],previewPages:urls};
 $('viewer').srcdoc=template.replace('/*EDITOR_CONFIG*/','window.MIJITAKU_CONFIG='+JSON.stringify(cfg).replaceAll('<','\\u003c')+';');$('viewer').hidden=false;previewed=true;message(`${selected.length}ページの誌面を読み込みました。`);
 }catch(e){invalidate();message(e.message);}finally{lock(false);}};
$('date').oninput=clearReservationError;
$('reserve').onclick=async()=>{
 if(busy)return;clearReservationError();
 if(!previewed)return reservationError('先に「誌面を確認」を押してください。');
 if(!enabled)await refresh();
 if(!enabled)return reservationError(availabilityReason);
 try{
  publicationDate($('date').value);
  $('summary').textContent=`${$('month').value}号・${selected.length}ページ / ${$('date').value.replace('T',' ')}（日本時間）`;
  if(typeof $('confirm').showModal!=='function')return reservationError('確認画面を開けません。Safariで編集室を開き直してください。');
  $('confirm').showModal();
 }catch(e){reservationError(e.message||'確認画面を開けませんでした。');}
};
$('close').onclick=()=>$('confirm').close();
const base64=file=>new Promise((resolve,reject)=>{const reader=new FileReader();reader.onload=()=>resolve(String(reader.result).split(',')[1]);reader.onerror=reject;reader.readAsDataURL(file);});
$('save').onclick=async()=>{if(busy)return;$('confirm').close();lock(true);try{
 const publishAt=publicationDate($('date').value).toISOString();
 for(let i=0;i<selected.length;i++){message(`画像を保存しています ${i+1} / ${selected.length}`);if(!receipts[i])receipts[i]=(await api('/api/uploads',{revision,page:i+1,content:await base64(selected[i])})).receipt;}
 await api('/api/reservations',{revision,issueId:$('month').value,publishAt,images:receipts});message('予約を保存しました。');invalidate();await refresh();
 }catch(e){message(e.message+'\n通信が途切れた場合は、一覧を更新して保存結果を確認してください。');}finally{lock(false);}};
const labels={reserved:'予約中',processing:'公開反映待ち',published:'公開済み',cancelled:'取消済み',failed:'失敗'};
async function refresh(){try{const data=await api('/api/reservations');enabled=data.enabled;availabilityReason=enabled?'':'予約保存は現在停止しています。';$('jobs').replaceChildren();for(const j of data.jobs){const li=document.createElement('li');li.textContent=`${j.issueId} / ${labels[j.status]} / ${new Date(j.publishAt).toLocaleString('ja-JP',{timeZone:'Asia/Tokyo'})}（日本時間）${j.error?' / '+j.error:''}`;if(enabled&&['reserved','processing'].includes(j.status)){for(const [action,label] of [['publish-now','今すぐ公開'],...(j.status==='reserved'?[['cancel','取消']]:[])]){const b=document.createElement('button');b.textContent=label;b.onclick=async()=>{if(!confirm(`${j.issueId}を「${label}」しますか？`))return;b.disabled=true;try{await api(`/api/reservations/${j.revision}/${action}`,{});await refresh();message(action==='publish-now'?'公開処理を依頼しました。反映まで時間がかかることがあります。':'予約を取り消しました。');}catch(e){message(e.message);b.disabled=false;}};li.append(b);}}$('jobs').append(li);}if(!enabled)message('ログイン済みです。予約保存は動作確認が終わるまで停止しています。');else if(['接続を確認しています。','ログイン済みです。予約保存は動作確認が終わるまで停止しています。'].includes($('status').textContent))message('ログイン済みです。誌面と公開日時を指定してください。');$('reserve').disabled=!previewed||busy;}catch(e){enabled=false;availabilityReason=e.message;message(e.message);$('reserve').disabled=!previewed||busy;}}
$('refresh').onclick=refresh;refresh();
