'use server';
import { auth } from '@/lib/auth';
import { redirect } from 'next/navigation';
export async function signIn(formData: FormData) {
  const email=String(formData.get('email')||'').trim().toLowerCase();
  const password=String(formData.get('password')||'');
  const {error}=await auth.signIn.email({email,password});
  if(error) redirect('/?error=login');
  redirect('/');
}
export async function signUp(formData: FormData) {
  const name=String(formData.get('name')||'').trim();
  const email=String(formData.get('email')||'').trim().toLowerCase();
  const password=String(formData.get('password')||'');
  if(!name||!email||password.length<8) redirect('/?error=signup');
  const {error}=await auth.signUp.email({name,email,password});
  if(error) redirect('/?error=signup');
  redirect('/?notice=verify&email='+encodeURIComponent(email));
}
export async function verifyEmail(formData: FormData) {
  const email=String(formData.get('email')||'').trim().toLowerCase();
  const otp=String(formData.get('otp')||'').trim();
  if(!email||!/^[0-9]{6}$/.test(otp)) redirect('/?notice=verify&email='+encodeURIComponent(email)+'&error=otp');
  const {error}=await auth.emailOtp.verifyEmail({email,otp});
  if(error) redirect('/?notice=verify&email='+encodeURIComponent(email)+'&error=otp');
  redirect('/?notice=verified');
}
export async function resendVerificationCode(formData: FormData) {
  const email=String(formData.get('email')||'').trim().toLowerCase();
  if(!email) redirect('/?error=signup');
  const {error}=await auth.emailOtp.sendVerificationOtp({email,type:'email-verification'});
  if(error) redirect('/?notice=verify&email='+encodeURIComponent(email)+'&error=resend');
  redirect('/?notice=verify&email='+encodeURIComponent(email)+'&resent=1');
}
export async function sendPasswordResetOtp(formData: FormData) {
  const email=String(formData.get('email')||'').trim().toLowerCase();
  if(!email) redirect('/?notice=forgot&error=reset-send');
  const response=await fetch(process.env.NEON_AUTH_BASE_URL + '/email-otp/send-verification-otp', {
    method:'POST',
    headers:{'content-type':'application/json'},
    body:JSON.stringify({email,type:'forget-password'}),
    cache:'no-store'
  });
  if(!response.ok) redirect('/?notice=forgot&email='+encodeURIComponent(email)+'&error=reset-send');
  redirect('/?notice=reset&email='+encodeURIComponent(email));
}
export async function resetPasswordOtp(formData: FormData) {
  const email=String(formData.get('email')||'').trim().toLowerCase();
  const otp=String(formData.get('otp')||'').trim();
  const password=String(formData.get('password')||'');
  if(!email||!/^[0-9]{6}$/.test(otp)||password.length<8) redirect('/?notice=reset&email='+encodeURIComponent(email)+'&error=reset-code');
  const response=await fetch(process.env.NEON_AUTH_BASE_URL + '/email-otp/reset-password', {
    method:'POST',
    headers:{'content-type':'application/json'},
    body:JSON.stringify({email,otp,password}),
    cache:'no-store'
  });
  if(!response.ok) redirect('/?notice=reset&email='+encodeURIComponent(email)+'&error=reset-code');
  redirect('/?notice=password-reset');
}
export async function signOut(){ await auth.signOut(); redirect('/'); }

export async function openForgotPassword(formData: FormData) {
  const email=String(formData.get('email')||'').trim().toLowerCase();
  redirect('/?notice=forgot&email='+encodeURIComponent(email));
}
