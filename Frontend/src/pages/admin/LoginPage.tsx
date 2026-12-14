import { useRef, useState } from 'react'
import type { FormEvent, ReactNode } from 'react'
import { ArrowLeft, ArrowRight, Eye, EyeOff, LoaderCircle } from 'lucide-react'
import { zodResolver } from '@hookform/resolvers/zod'
import { useForm } from 'react-hook-form'
import { Link } from 'react-router'
import hero from '../../assets/admin-architecture.webp'
import { Alert } from '../../Components/admin/Alert'
import { Brand } from '../../Components/admin/Brand'
import type { Credentials } from '../../features/auth/auth.api'
import { authErrorMessage } from '../../features/auth/authMessages'
import base from '../../styles/admin.module.css'
import { loginSchema } from './loginSchema'
import styles from './LoginPage.module.css'

export function LoginLayout({ children }: { children: ReactNode }) {
  return (
    <div className={styles.layout}>
      <div className={styles.body}>
        <header className={styles.header}><Brand /></header>
        <main className={styles.main}>{children}</main>
        <footer className={styles.footer}>
          <Link className={base.textLink} to="/">
            <ArrowLeft size={16} aria-hidden="true" /> Voltar ao portfólio
          </Link>
        </footer>
      </div>
      <div className={styles.photo} aria-hidden="true"><img src={hero} alt="" /></div>
    </div>
  )
}

export function LoginPage({ ended, onLogin }: {
  ended: boolean
  onLogin: (credentials: Credentials) => Promise<void>
}) {
  const submitting = useRef(false)
  const [visible, setVisible] = useState(false)
  const [loginError, setLoginError] = useState<string>()
  const { register, handleSubmit, formState: { errors, isSubmitting } } = useForm<Credentials>({
    resolver: zodResolver(loginSchema),
    defaultValues: { email: '', password: '' },
  })

  async function submit(credentials: Credentials) {
    setLoginError(undefined)
    try {
      await onLogin(credentials)
    } catch (error) {
      setLoginError(authErrorMessage(error, 'login'))
    }
  }

  async function submitForm(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    if (submitting.current) return
    submitting.current = true
    try {
      await handleSubmit(submit)(event)
    } finally {
      submitting.current = false
    }
  }


  return (
    <>
      <h1 className={styles.title}>Entrar no painel</h1>
      <p className={styles.lead}>Acesse a área administrativa do seu portfólio.</p>
      <form className={styles.form} onSubmit={submitForm} noValidate>
        {ended && !loginError && (
          <Alert info>Sua sessão foi encerrada. Entre novamente para continuar.</Alert>
        )}
        {loginError && <Alert>{loginError}</Alert>}
        <div className={styles.field}>
          <label htmlFor="email">E-mail</label>
          <input
            id="email"
            type="email"
            autoComplete="username"
            autoCapitalize="none"
            spellCheck={false}
            placeholder="nome@exemplo.com"
            required
            aria-invalid={Boolean(errors.email)}
            aria-describedby={errors.email ? 'email-error' : undefined}
            readOnly={isSubmitting}
            {...register('email')}
          />
          {errors.email && <p id="email-error" className={styles.error}>{errors.email.message}</p>}
        </div>
        <div className={styles.field}>
          <label htmlFor="password">Senha</label>
          <div className={styles.password}>
            <input
              id="password"
              type={visible ? 'text' : 'password'}
              autoComplete="current-password"
              autoCapitalize="none"
              spellCheck={false}
              required
              aria-invalid={Boolean(errors.password)}
              aria-describedby={errors.password ? 'password-error' : undefined}
              readOnly={isSubmitting}
              {...register('password')}
            />
            <button
              type="button"
              className={base.iconButton}
              onClick={() => setVisible(!visible)}
              aria-label={visible ? 'Ocultar senha' : 'Mostrar senha'}
            >
              {visible ? <EyeOff size={19} aria-hidden="true" /> : <Eye size={19} aria-hidden="true" />}
            </button>
          </div>
          {errors.password && <p id="password-error" className={styles.error}>{errors.password.message}</p>}
        </div>
        <button type="submit" className={`${base.button} ${styles.submit}`} disabled={isSubmitting}>
          {isSubmitting ? 'Entrando…' : 'Entrar'}
          {isSubmitting
            ? <LoaderCircle className={base.spinner} size={19} aria-hidden="true" />
            : <ArrowRight size={19} aria-hidden="true" />}
        </button>
      </form>
    </>
  )
}
