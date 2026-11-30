'use client';
import {useState,useEffect} from 'react';
import {BookOpen,ShieldCheck,KeyRound,Eye,EyeOff,GraduationCap,Check,ArrowLeft} from 'lucide-react';
export default function Login(){
  const [mode,setMode]=useState<'login'|'resetPassword'|'changePassword'>('login'),[busy,setBusy]=useState(false),[error,setError]=useState(''),[success,setSuccess]=useState(''),[show,setShow]=useState(false),[ready,setReady]=useState(false);
  useEffect(()=>{document.documentElement.dataset.theme='dark';if(new URLSearchParams(location.search).has('change'))setMode('changePassword');setReady(true);},[]);
  function switchMode(m:typeof mode){setMode(m);setError('');setSuccess('');}
  async function submit(e:React.FormEvent<HTMLFormElement>){
    e.preventDefault();setError('');setSuccess('');const f=new FormData(e.currentTarget);
    if(mode!=='login'&&f.get('password')!==f.get('confirm')){setError('As senhas não conferem.');return;}
    setBusy(true);try{
      const r=await fetch('/api/auth',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({action:mode,currentPassword:f.get('currentPassword'),email:f.get('email'),password:f.get('password'),code:f.get('code')})});
      const data=await r.json() as {error?:string;mustChangePassword?:boolean};if(!r.ok)throw new Error(data.error);
      if(mode==='resetPassword'){switchMode('login');setSuccess('Senha redefinida. Entre com a nova senha.');}
      else if(data.mustChangePassword){switchMode('changePassword');}
      else location.assign('/');
    }catch(e){setError((e as Error).message);}finally{setBusy(false);}
  }
  const titles={login:'Bom ter você por aqui.',resetPassword:'Recupere seu acesso.',changePassword:'Uma senha só sua.'};
  return <main className="auth-page"><section className="auth-story"><a href="/login" className="brand"><span className="brand-icon"><BookOpen size={26}/></span>educa<span className="brand-dot">.</span></a><div className="auth-story-content"><span className="eyebrow">SEU ESPAÇO DE FORMAÇÃO</span><h1>Conhecimento<br/>que conecta.<br/><em>Pessoas que<br/>transformam.</em></h1><p>Currículo, formação e materiais para transformar a prática pedagógica.</p><div className="auth-illustration" aria-hidden="true"><div className="auth-orbit"/><div className="auth-book"><BookOpen size={78} strokeWidth={1}/><span>APRENDER E<br/>COMPARTILHAR</span></div><div className="auth-floating"><GraduationCap size={22}/><span>O futuro se aprende.<small>Um passo de cada vez.</small></span></div></div></div><footer><ShieldCheck size={17}/>Seu aprendizado, em um ambiente de confiança.</footer></section><section className="auth-main"><div className="auth-card"><div className="auth-badge"><KeyRound size={16}/>ACESSO À PLATAFORMA</div><h2>{titles[mode]}</h2><p>{mode==='login'?'Entre com seu e-mail e senha para continuar de onde parou.':mode==='changePassword'?'Substitua a senha temporária antes de acessar a plataforma.':'Peça um código de recuperação ao administrador.'}</p>
  <form key={mode} className="form-stack auth-form" method="post" action="/api/auth" data-ready={ready} onSubmit={submit}>
    {mode!=='changePassword'&&<label>E-mail<input type="email" name="email" autoComplete="email" maxLength={254} required placeholder="voce@exemplo.com"/></label>}
    {mode==='resetPassword'&&<label>Código de recuperação<input name="code" required minLength={5} maxLength={100} autoComplete="off" placeholder="Cole o código recebido" className="code-input"/></label>}
    {mode==='changePassword'&&<label>Senha temporária ou atual<input type="password" name="currentPassword" autoComplete="current-password" required/></label>}
    <label>{mode==='login'?'Senha':'Crie sua senha'}<span className="password-field"><input type={show?'text':'password'} name="password" autoComplete={mode==='login'?'current-password':'new-password'} minLength={mode==='login'?1:10} maxLength={128} required placeholder={mode==='login'?'Sua senha de acesso':'Pelo menos 10 caracteres'}/><button type="button" aria-label={show?'Ocultar senha':'Mostrar senha'} onClick={()=>setShow(!show)}>{show?<EyeOff size={18}/>:<Eye size={18}/>}</button></span></label>
    {mode!=='login'&&<label>Confirme a senha<input name="confirm" type="password" autoComplete="new-password" minLength={10} maxLength={128} required placeholder="Digite a senha novamente"/></label>}
    {mode==='login'&&<button type="button" className="auth-forgot" onClick={()=>switchMode('resetPassword')}>Esqueci minha senha</button>}
    {error&&<div role="alert" className="form-error">{error}</div>}{success&&<div role="status" className="auth-success"><Check size={17}/>{success}</div>}
    <button type="submit" className="button primary auth-submit" disabled={busy||!ready}>{busy?'Aguarde…':mode==='login'?'Entrar na plataforma':mode==='changePassword'?'Salvar senha e continuar':'Redefinir senha'}</button>
  </form>{mode==='resetPassword'&&<button className="text-button" onClick={()=>switchMode('login')}><ArrowLeft size={16}/>Voltar ao login</button>}<div className="auth-note"><ShieldCheck size={17}/><span>Seu acesso é criado pelo administrador. Solicite seus dados de entrada.</span></div></div><footer>Educa · Aprender abre caminhos.</footer></section></main>;
}
