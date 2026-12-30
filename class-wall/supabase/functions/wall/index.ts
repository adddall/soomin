import {createClient} from "npm:@supabase/supabase-js@2.49.8";
const db=createClient(Deno.env.get("SUPABASE_URL")!,Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!,{auth:{persistSession:false}});
const files=db.storage.from("class-files");
const headers={"Access-Control-Allow-Origin":"*","Access-Control-Allow-Headers":"content-type","Access-Control-Allow-Methods":"POST, OPTIONS","Cache-Control":"no-store","Content-Type":"application/json"};
const reply=(value,status=200)=>new Response(JSON.stringify(value),{headers,status});
function check(ok,msg="권한이 없거나 잘못된 요청이에요."){if(!ok)throw new Error(msg)}
async function run(q){const {error,data}=await q;if(error){console.error(error.code||error.status);throw Error("저장소 요청에 실패했어요. 다시 시도해 주세요.")}return data}
const clean=(s,n)=>String(s??"").trim().slice(0,n);
const uuid=s=>typeof s==="string"&&/^[a-f0-9]{8}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{12}$/.test(s);
Deno.serve(async req=>{
 if(req.method==="OPTIONS")return reply({});
 if(req.method!=="POST")return reply({error:"POST only"},405);
 try{
 const {action,key,client,id,p={}}=await req.json();
 check(uuid(key)&&uuid(client),"초대 링크를 다시 확인해 주세요.");
 const b=await run(db.from("boards").select("*").or("invite.eq."+key+",admin.eq."+key).maybeSingle());
 check(b,"유효한 링크가 아니에요. 선생님께 새 링크를 요청하세요.");
 const admin=b.admin===key, board_id=b.id;
 const who=Array.from(new Uint8Array(await crypto.subtle.digest("SHA-256",new TextEncoder().encode(board_id+client)))).join("-");
 const rows=t=>db.from(t).select("*").eq("board_id",board_id);
 const target=t=>db.from(t);
 if(action==="load"){
 const [sections,cards,likes]=await Promise.all([run(rows("sections").order("position")),run(rows("cards").order("position")),run(rows("card_likes"))]);
 const paths=cards.flatMap(c=>[c.image_url,c.attachment]).filter(x=>x?.startsWith(board_id+"/"));
 const urls=new Map();
 if(paths.length)for(const item of await run(files.createSignedUrls([...new Set(paths)],3600)))if(item.signedUrl)urls.set(item.path,item.signedUrl);
 for(const c of cards){c.author_id=c.author_id===who?client:"";c.image_url=urls.get(c.image_url)||c.image_url;c.fileUrl=urls.get(c.attachment)||null}
 for(const l of likes)l.client_id=l.client_id===who?client:"";
 return reply({board:{id:board_id,title:b.title,closed:b.closed,invite:b.invite,admin},sections,cards,likes})
 }
 check(admin||!b.closed,"제출이 마감되었어요.");
 if(action==="upload"){
 const ext=clean(p.ext,8).toLowerCase();
 check(/^(jpg|jpeg|png|webp|pdf|pptx?|docx?|xlsx?|hwp|hwpx|mp4|mov|webm|m4v)$/.test(ext));
 const path=board_id+"/"+who+"/"+crypto.randomUUID()+"."+ext;
 return reply({path,token:(await run(files.createSignedUploadUrl(path))).token})
 }
 if(action==="create"||action==="edit"||action==="delete"||action==="like"){
 let old;
 if(action!=="create"){check(uuid(id));old=await run(rows("cards").eq("id",id).single());check(admin||old.author_id===who||action==="like")}
 if(action==="like"){
 if(p.on)await run(db.from("card_likes").upsert({board_id,card_id:id,client_id:who}));
 else await run(db.from("card_likes").delete().eq("card_id",id).eq("client_id",who));
 }else if(action==="delete"){
 await run(db.from("cards").delete().eq("id",id).eq("board_id",board_id));
 }else{
 const data:any={title:clean(p.title,160),author_name:clean(p.author_name,48),content:clean(p.content,6000),section_id:p.section_id,color:clean(p.color,20)};
 check(data.author_name&&uuid(data.section_id));
 for(const k of ["image_url","attachment"]){
 if(p[k]===undefined||p[k]===old?.[k])continue;
 const path=p[k];
 if(path!==null){
 check(typeof path==="string"&&path.startsWith(board_id+"/"+who+"/")&&/^[a-f0-9-]+\.[a-z0-9]+$/.test(path.split("/").at(-1))&&path.split("/").length===3);
 if(k==="image_url")check(path.endsWith(".jpg"));
 await run(files.createSignedUrl(path,60));
 }
 data[k]=path;
 if(k==="attachment")data.filename=clean(p.filename,180)
 }
 if(old)await run(db.from("cards").update(data).eq("id",id).eq("board_id",board_id));
 else await run(db.from("cards").insert({...data,board_id,author_id:who,position:Number(p.position)||0}))
 }
 }else{
 check(admin);
 const title=clean(p.title,100);
 switch(action){
 case "title":check(title);await run(db.from("boards").update({title}).eq("id",board_id));break;
 case "close":await run(db.from("boards").update({closed:!!p.closed}).eq("id",board_id));break;
 case "rotate":await run(db.from("boards").update({invite:crypto.randomUUID()}).eq("id",board_id));break;
 case "section":check(title);await run(db.from("sections").insert({board_id,title,position:p.position}));break;
 case "rename":check(title&&uuid(id));await run(db.from("sections").update({title}).eq("board_id",board_id).eq("id",id));break;
 case "remove":check(uuid(id));check(!(await run(rows("cards").eq("section_id",id).limit(1))).length,"자료가 남아 있어요. 먼저 다른 섹션으로 옮겨 주세요.");await run(db.from("sections").delete().eq("board_id",board_id).eq("id",id));break;
 case "move":for(const u of p.updates)await run(db.from("cards").update({section_id:u.section_id,position:u.position}).eq("id",u.id).eq("board_id",board_id));break;
 default:check(false)
 }
 }
 return reply({ok:true});
 }catch(e){return reply({error:e.message},400)}
});