import { neon } from '@neondatabase/serverless';
import { auth } from '@/lib/auth';
import { NextResponse } from 'next/server';
import type { NextRequest } from 'next/server';
export const runtime='nodejs';
const sql=()=>neon(process.env.DATABASE_URL!);
const denied=()=>NextResponse.json({ok:false,error:'يلزم تسجيل الدخول'},{status:401});
const forbidden=()=>NextResponse.json({ok:false,error:'هذه الصلاحية للمدير فقط'},{status:403});
const validDate=(s:string)=>/^\d{4}-\d{2}-\d{2}$/.test(s)&&!Number.isNaN(Date.parse(s));
async function current(){
 const {data,error}=await auth.getSession(); if(error||!data?.user?.email)return null;
 const q=sql(),email=data.user.email.toLowerCase(),admin=(process.env.FATARNA_ADMIN_EMAIL||'').trim().toLowerCase();
 const verified=Boolean(admin&&email===admin&&(data.user as {emailVerified?:boolean}).emailVerified===true);
 const rows=await q`INSERT INTO fatarna.employees(full_name,email,role,is_active) VALUES(${data.user.name||email},${email},${verified?'admin':'employee'},true)
 ON CONFLICT(email) DO UPDATE SET full_name=EXCLUDED.full_name,role=CASE WHEN ${verified} THEN 'admin' ELSE fatarna.employees.role END,updated_at=now()
 RETURNING id,full_name,email,role,is_active`;
 return rows[0]?.is_active?{employee:rows[0]}:null;
}
export async function GET(req:NextRequest){
 try{
  const c=await current();if(!c)return denied();const q=sql(),a=req.nextUrl.searchParams.get('action')||'me';
  if(a==='me')return NextResponse.json({ok:true,employee:c.employee});
  if(a==='day'){
   const date=req.nextUrl.searchParams.get('date')||'';if(!validDate(date))return NextResponse.json({ok:false,error:'تاريخ غير صالح'},{status:400});
   const ds=await q`SELECT id,breakfast_date,status FROM fatarna.breakfast_days WHERE breakfast_date=${date}::date`;
   if(!ds.length)return NextResponse.json({ok:true,day:null,items:[],myVotes:[]});
   const d=ds[0],items=await q`SELECT i.id,i.name,i.description,(SELECT count(*)::int FROM fatarna.votes v WHERE v.breakfast_item_id=i.id) vote_count FROM fatarna.breakfast_items i WHERE i.breakfast_day_id=${d.id} AND i.is_active=true AND i.approval_status='approved' ORDER BY i.created_at`;
   const vs=await q`SELECT breakfast_item_id FROM fatarna.votes WHERE breakfast_day_id=${d.id} AND employee_id=${c.employee.id}`;
   return NextResponse.json({ok:true,day:d,items,myVotes:vs.map(x=>x.breakfast_item_id)});
  }
  if(a==='suggestions'){
   const rows=c.employee.role==='admin'?await q`SELECT i.id,i.name,i.approval_status,d.breakfast_date,e.full_name suggested_by_name FROM fatarna.breakfast_items i JOIN fatarna.breakfast_days d ON d.id=i.breakfast_day_id LEFT JOIN fatarna.employees e ON e.id=i.suggested_by WHERE i.approval_status='pending' ORDER BY i.created_at DESC`:await q`SELECT i.id,i.name,i.approval_status,d.breakfast_date FROM fatarna.breakfast_items i JOIN fatarna.breakfast_days d ON d.id=i.breakfast_day_id WHERE i.suggested_by=${c.employee.id} ORDER BY i.created_at DESC`;
   return NextResponse.json({ok:true,suggestions:rows});
  }
  if(a==='staff'){if(c.employee.role!=='admin')return forbidden();return NextResponse.json({ok:true,employees:await q`SELECT id,full_name,email,role,is_active FROM fatarna.employees ORDER BY full_name`})}
  if(a==='balances'){
   const rows=c.employee.role==='admin'?await q`SELECT employee_id,full_name,breakfast_date,amount_due,amount_paid,balance FROM fatarna.employee_breakfast_balances ORDER BY breakfast_date DESC,full_name`:await q`SELECT employee_id,full_name,breakfast_date,amount_due,amount_paid,balance FROM fatarna.employee_breakfast_balances WHERE employee_id=${c.employee.id} ORDER BY breakfast_date DESC`;
   return NextResponse.json({ok:true,balances:rows});
  }
  if(a==='invoices'){
   const rows=c.employee.role==='admin'?await q`SELECT i.id,i.invoice_number,i.vendor_name,d.breakfast_date,i.total_amount FROM fatarna.invoices i JOIN fatarna.breakfast_days d ON d.id=i.breakfast_day_id ORDER BY d.breakfast_date DESC LIMIT 100`:await q`SELECT DISTINCT i.id,i.invoice_number,i.vendor_name,d.breakfast_date,i.total_amount FROM fatarna.invoices i JOIN fatarna.breakfast_days d ON d.id=i.breakfast_day_id JOIN fatarna.invoice_items ii ON ii.invoice_id=i.id JOIN fatarna.item_participants ip ON ip.invoice_item_id=ii.id WHERE ip.employee_id=${c.employee.id} ORDER BY d.breakfast_date DESC LIMIT 100`;
   return NextResponse.json({ok:true,invoices:rows});
  }
  return NextResponse.json({ok:false,error:'إجراء غير معروف'},{status:400});
 }catch(e){console.error('Fatarna GET',e);return NextResponse.json({ok:false,error:'تعذر تنفيذ الطلب'},{status:500})}
}
export async function POST(req:NextRequest){
 try{
  const c=await current();if(!c)return denied();const q=sql(),b=await req.json(),a=b.action;
  if(a==='suggest'||a==='add-choice'){
   if(a==='add-choice'&&c.employee.role!=='admin')return forbidden();
   const name=String(b.name||'').trim(),date=String(b.date||'');if(!name||name.length>100||!validDate(date))return NextResponse.json({ok:false,error:'أدخل اسمًا وتاريخًا صحيحين'},{status:400});
   const ds=await q`INSERT INTO fatarna.breakfast_days(breakfast_date,status,created_by) VALUES(${date}::date,'voting',${c.employee.id}) ON CONFLICT(breakfast_date) DO UPDATE SET breakfast_date=EXCLUDED.breakfast_date WHERE fatarna.breakfast_days.status IN ('voting','closed') RETURNING id`;
   if(!ds.length)return NextResponse.json({ok:false,error:'لا يمكن إضافة اختيارات لهذا اليوم'},{status:409});
   const rows=await q`INSERT INTO fatarna.breakfast_items(breakfast_day_id,name,suggested_by,approval_status) VALUES(${ds[0].id},${name},${c.employee.id},${a==='suggest'?'pending':'approved'}) ON CONFLICT(breakfast_day_id,name) DO NOTHING RETURNING id`;
   if(!rows.length)return NextResponse.json({ok:false,error:'الاختيار موجود بالفعل'},{status:409});return NextResponse.json({ok:true});
  }
  if(a==='vote'){
   const date=String(b.date||''),ids=Array.isArray(b.itemIds)?b.itemIds.map(String):[];if(!validDate(date))return NextResponse.json({ok:false,error:'تاريخ غير صالح'},{status:400});
   const ds=await q`SELECT id FROM fatarna.breakfast_days WHERE breakfast_date=${date}::date AND status='voting'`;if(!ds.length)return NextResponse.json({ok:false,error:'التصويت مغلق'},{status:409});
   const safe=ids.filter((x:string)=>/^[0-9a-f-]{36}$/i.test(x)).slice(0,50);
   await q`WITH del AS (DELETE FROM fatarna.votes WHERE breakfast_day_id=${ds[0].id} AND employee_id=${c.employee.id}), wanted AS (SELECT DISTINCT value::uuid id FROM jsonb_array_elements_text(${JSON.stringify(safe)}::jsonb)) INSERT INTO fatarna.votes(breakfast_day_id,employee_id,breakfast_item_id) SELECT ${ds[0].id},${c.employee.id},w.id FROM wanted w JOIN fatarna.breakfast_items i ON i.id=w.id WHERE i.breakfast_day_id=${ds[0].id} AND i.is_active AND i.approval_status='approved' ON CONFLICT DO NOTHING`;return NextResponse.json({ok:true});
  }
  if(['approve','reject','toggle-voting','deactivate','update-choice','save-invoice','record-payment'].includes(a)&&c.employee.role!=='admin')return forbidden();
  if(a==='approve'||a==='reject'){
   const rows=await q`UPDATE fatarna.breakfast_items SET approval_status=${a==='approve'?'approved':'rejected'},updated_at=now() WHERE id=${String(b.itemId)}::uuid AND approval_status='pending' RETURNING id`;return NextResponse.json({ok:rows.length>0});
  }
  if(a==='toggle-voting'){
   const date=String(b.date||'');if(!validDate(date))return NextResponse.json({ok:false,error:'تاريخ غير صالح'},{status:400});
   const rows=await q`UPDATE fatarna.breakfast_days SET status=${b.open===true?'voting':'closed'} WHERE breakfast_date=${date}::date AND status IN ('voting','closed') RETURNING id,status`;
   if(!rows.length)return NextResponse.json({ok:false,error:'لا يمكن تغيير حالة التصويت لهذا اليوم'},{status:409});return NextResponse.json({ok:true,day:rows[0]});
  }
  if(a==='deactivate'||a==='update-choice'){
   const id=String(b.itemId||'');if(!/^[0-9a-f-]{36}$/i.test(id))return NextResponse.json({ok:false,error:'معرّف غير صالح'},{status:400});
   if(a==='deactivate'){
    const rows=await q`UPDATE fatarna.breakfast_items SET is_active=false,updated_at=now() WHERE id=${id}::uuid AND NOT EXISTS(SELECT 1 FROM fatarna.votes WHERE breakfast_item_id=${id}::uuid) AND NOT EXISTS(SELECT 1 FROM fatarna.invoice_items WHERE breakfast_item_id=${id}::uuid) RETURNING id`;return NextResponse.json({ok:rows.length>0,error:rows.length?null:'الاختيار مرتبط بتصويت أو فاتورة'});
   }
   const name=String(b.name||'').trim();if(!name||name.length>100)return NextResponse.json({ok:false,error:'اسم الاختيار غير صالح'},{status:400});
   const rows=await q`UPDATE fatarna.breakfast_items SET name=${name},updated_at=now() WHERE id=${id}::uuid AND NOT EXISTS(SELECT 1 FROM fatarna.votes WHERE breakfast_item_id=${id}::uuid) AND NOT EXISTS(SELECT 1 FROM fatarna.invoice_items WHERE breakfast_item_id=${id}::uuid) RETURNING id`;return NextResponse.json({ok:rows.length>0,error:rows.length?null:'الاختيار مرتبط بتصويت أو فاتورة'});
  }
  if(a==='save-invoice'){
   const date=String(b.date||''),items=Array.isArray(b.items)?b.items:[];if(!validDate(date)||!items.length)return NextResponse.json({ok:false,error:'بيانات الفاتورة غير مكتملة'},{status:400});
   const clean=items.map((x:any)=>({name:String(x.name||'').trim(),qty:Number(x.quantity),price:Number(x.unitPrice),people:Array.isArray(x.participants)?[...new Set(x.participants.map(String))]:[]}));
   const uuid=/^[0-9a-f-]{36}$/i;
   if(clean.some((x:{name:string;qty:number;price:number;people:string[]})=>!x.name||x.name.length>120||!Number.isFinite(x.qty)||x.qty<=0||!Number.isFinite(x.price)||x.price<0||!x.people.length||x.people.some((id:string)=>!uuid.test(id))))return NextResponse.json({ok:false,error:'تحقق من بنود الفاتورة والمشاركين'},{status:400});
   const total=Math.round(clean.reduce((s:number,x:{qty:number;price:number})=>s+x.qty*x.price,0)*100)/100;
   const existing=await q`SELECT i.id FROM fatarna.invoices i JOIN fatarna.breakfast_days d ON d.id=i.breakfast_day_id WHERE d.breakfast_date=${date}::date`;
   if(existing.length)return NextResponse.json({ok:false,error:'توجد فاتورة مسجلة لهذا اليوم؛ لا يتم استبدالها تلقائيًا حفاظًا على البيانات'},{status:409});
   const day=await q`INSERT INTO fatarna.breakfast_days(breakfast_date,status,created_by) VALUES(${date}::date,'invoiced',${c.employee.id}) ON CONFLICT(breakfast_date) DO UPDATE SET status='invoiced' WHERE fatarna.breakfast_days.status<>'settled' RETURNING id`;if(!day.length)return NextResponse.json({ok:false,error:'تمت تسوية هذا اليوم'},{status:409});
   const inv=await q`INSERT INTO fatarna.invoices(breakfast_day_id,invoice_number,vendor_name,invoice_date,total_amount,created_by) VALUES(${day[0].id},${String(b.invoiceNumber||'').slice(0,80)},${String(b.vendorName||'').slice(0,120)},${date}::date,${total},${c.employee.id}) ON CONFLICT(breakfast_day_id) DO NOTHING RETURNING id`;
   if(!inv.length)return NextResponse.json({ok:false,error:'توجد فاتورة مسجلة لهذا اليوم'},{status:409});
   for(const x of clean){const lineTotal=Math.round(x.qty*x.price*100)/100;const it=await q`INSERT INTO fatarna.invoice_items(invoice_id,item_name,quantity,unit_price,line_total) VALUES(${inv[0].id},${x.name},${x.qty},${x.price},${lineTotal}) RETURNING id`;for(const pid of x.people)await q`INSERT INTO fatarna.item_participants(invoice_item_id,employee_id) VALUES(${it[0].id},${pid}::uuid) ON CONFLICT DO NOTHING`;}
   return NextResponse.json({ok:true});
  }
  if(a==='record-payment'){
   const date=String(b.date||''),amount=Number(b.amount),employeeId=String(b.employeeId||'');if(!validDate(date)||!Number.isFinite(amount)||amount<=0)return NextResponse.json({ok:false,error:'بيانات الدفعة غير صحيحة'},{status:400});
   const rows=await q`INSERT INTO fatarna.payments(employee_id,breakfast_day_id,amount,method) SELECT ${employeeId}::uuid,d.id,${Math.round(amount*100)/100},${String(b.method||'نقدي')} FROM fatarna.breakfast_days d JOIN fatarna.employees e ON e.id=${employeeId}::uuid AND e.is_active AND e.role='employee' JOIN fatarna.employee_breakfast_balances v ON v.breakfast_day_id=d.id AND v.employee_id=e.id AND v.balance>=${Math.round(amount*100)/100} WHERE d.breakfast_date=${date}::date RETURNING id`;
   if(!rows.length)return NextResponse.json({ok:false,error:'لا يوجد رصيد مستحق كافٍ لهذا الموظف'},{status:400});return NextResponse.json({ok:true});
  }
  return NextResponse.json({ok:false,error:'إجراء غير معروف'},{status:400});
 }catch(e){console.error('Fatarna POST',e);return NextResponse.json({ok:false,error:'تعذر تنفيذ الطلب'},{status:500})}
}
