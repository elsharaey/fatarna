import { auth } from '@/lib/auth';
import { Suspense } from 'react';
import { signIn, signUp, signOut, verifyEmail, resendVerificationCode } from './actions';
import Dashboard from './dashboard';
export const metadata = { title: 'فطارنا', description: 'إدارة إفطار الموظفين' };
async function HomeContent({error,notice,email,resent}:{error?:string;notice?:string;email?:string;resent?:string}){
 const {data}=await auth.getSession();
 if(data?.user) return <Dashboard user={{name:data.user.name,email:data.user.email}} signOut={signOut}/>;
 return <main className="auth-shell" dir="rtl"><section className="auth-card"><div className="brand-mark">ف</div><h1>فطارنا</h1><p className="muted">إدارة الإفطار والمشاركة والحسابات في مكان واحد</p>
 {error==='login'&&<p className="notice">تعذر تسجيل الدخول. تأكد من البريد وكلمة المرور، وأكمل التحقق من البريد إن لم تفعله.</p>}
 {error==='signup'&&<p className="notice">تعذر إنشاء الحساب. قد يكون البريد مسجلًا أو البيانات غير صحيحة.</p>}
 {notice==='verified'&&<p className="notice">تم التحقق من البريد بنجاح. يمكنك تسجيل الدخول الآن.</p>}
 {notice==='verify'&&<div className="verification-box"><h2>تأكيد البريد الإلكتروني</h2><p className="muted">أدخل رمز التحقق المكوّن من 6 أرقام الذي أرسلناه إلى بريدك الإلكتروني.</p>{error==='otp'&&<p className="notice">رمز التحقق غير صحيح أو انتهت صلاحيته. حاول مرة أخرى.</p>}{error==='resend'&&<p className="notice">تعذر إرسال رمز جديد الآن. حاول لاحقًا.</p>}{resent==='1'&&<p className="notice">تم طلب إرسال رمز تحقق جديد.</p>}<form action={verifyEmail} className="auth-form"><label>البريد الإلكتروني<input name="email" type="email" defaultValue={email||''} required/></label><label>رمز التحقق<input name="otp" type="text" inputMode="numeric" autoComplete="one-time-code" pattern="[0-9]{6}" maxLength={6} minLength={6} required/></label><button className="primary" type="submit">تأكيد البريد</button></form><form action={resendVerificationCode}><input type="hidden" name="email" value={email||''}/><button className="quiet" type="submit">إعادة إرسال الرمز</button></form></div>}
 <form action={signIn} className="auth-form"><h2>تسجيل الدخول</h2><label>البريد الإلكتروني<input name="email" type="email" autoComplete="email" required/></label><label>كلمة المرور<input name="password" type="password" autoComplete="current-password" required/></label><button className="primary" type="submit">دخول</button></form>
 <details><summary>إنشاء حساب موظف جديد</summary><form action={signUp} className="auth-form"><label>الاسم<input name="name" required/></label><label>البريد الإلكتروني<input name="email" type="email" required/></label><label>كلمة المرور (8 أحرف على الأقل)<input name="password" type="password" minLength={8} required/></label><button className="secondary" type="submit">إنشاء الحساب</button></form></details>
 <small className="muted">الحسابات الجديدة تبدأ بصلاحية موظف. صلاحية المدير العام مرتبطة ببريد المدير المحدد والتحقق منه.</small></section></main>;
}
export default async function Home({searchParams}:{searchParams:Promise<{error?:string;notice?:string;email?:string;resent?:string}>}){const params=await searchParams;return <Suspense fallback={<main className="loading">جارٍ التحميل…</main>}><HomeContent error={params.error} notice={params.notice} email={params.email} resent={params.resent}/></Suspense>}
