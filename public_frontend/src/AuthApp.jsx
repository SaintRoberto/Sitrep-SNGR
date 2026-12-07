import { useCallback, useEffect, useState } from 'react'
import App from './App.jsx'
import logo from './assets/LOGOECUADOR.png'
import { AUTH_TOKEN_KEY, authRequest } from './authApi.js'
import HydroBulletinPage from './HydroBulletinPage.jsx'
import { ECUADOR_PROVINCES } from './utils/impactMap.js'
import { generateAndUploadSitrepBatch } from './utils/batchSitrepGenerator.js'
import './auth.css'

const EMPTY_USER = {
  nombre: '', apellido: '', nombre_usuario: '', correo: '', rol: 'usuario', tipo_usuario: 'nacional', activo: true, password: '',
}

const padDatePart = (value) => String(value).padStart(2, '0')
const toDateTimeInput = (date) => `${date.getFullYear()}-${padDatePart(date.getMonth() + 1)}-${padDatePart(date.getDate())}T${padDatePart(date.getHours())}:${padDatePart(date.getMinutes())}`

function LoginPage({ onLogin }) {
  const [usuario, setUsuario] = useState('')
  const [password, setPassword] = useState('')
  const [showPassword, setShowPassword] = useState(false)
  const [error, setError] = useState('')
  const [loading, setLoading] = useState(false)

  const submit = async (event) => {
    event.preventDefault()
    setError('')
    setLoading(true)
    try {
      const data = await authRequest('/api/auth/login', {
        method: 'POST', body: JSON.stringify({ usuario, password }),
      })
      onLogin(data)
    } catch (requestError) {
      setError(requestError.message)
    } finally {
      setLoading(false)
    }
  }

  return (
    <main className="login-page">
      <section className="login-card">
        <div className="login-brand">
          <div className="login-logo" role="img" aria-label="Gobierno del Ecuador - Secretaría Nacional de Gestión de Riesgos">
            <img src={logo} alt="" className="login-logo-color" />
            <img src={logo} alt="" className="login-logo-white-text" aria-hidden="true" />
          </div>
          <div>
            <span>Sistema institucional</span>
            <h1>SITREP Automate</h1>
            <p>Generación de informes de situación</p>
          </div>
        </div>
        <form onSubmit={submit} className="login-form">
          <div className="login-heading">
            <h2>Iniciar sesión</h2>
            <p>Ingrese sus credenciales para acceder al sistema.</p>
          </div>
          <label>
            Usuario o correo
            <input value={usuario} onChange={(event) => setUsuario(event.target.value)} autoComplete="username" autoFocus required />
          </label>
          <label>
            Contraseña
            <span className="password-input-wrap">
              <input type={showPassword ? 'text' : 'password'} value={password} onChange={(event) => setPassword(event.target.value)} autoComplete="current-password" required />
              <button
                type="button"
                className="password-visibility-button"
                onClick={() => setShowPassword((visible) => !visible)}
                aria-label={showPassword ? 'Ocultar contraseña' : 'Mostrar contraseña'}
                title={showPassword ? 'Ocultar contraseña' : 'Mostrar contraseña'}
              >
                {showPassword ? (
                  <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M3 3l18 18M10.6 10.7a2 2 0 002.7 2.7M9.9 4.2A10.8 10.8 0 0112 4c5.5 0 9 6 9 6a17.7 17.7 0 01-2.1 2.8M6.6 6.6C4.3 8.1 3 10 3 10s3.5 6 9 6c1.3 0 2.5-.3 3.5-.8" /></svg>
                ) : (
                  <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M3 12s3.5-6 9-6 9 6 9 6-3.5 6-9 6-9-6-9-6z" /><circle cx="12" cy="12" r="2.5" /></svg>
                )}
              </button>
            </span>
          </label>
          {error && <div className="auth-alert auth-alert-error">{error}</div>}
          <button className="auth-primary-button" type="submit" disabled={loading}>
            {loading ? 'Ingresando…' : 'Ingresar'}
          </button>
        </form>
      </section>
    </main>
  )
}

function ChangePasswordPage({ token, onChanged, onLogout }) {
  const [password, setPassword] = useState('')
  const [confirmation, setConfirmation] = useState('')
  const [error, setError] = useState('')
  const [loading, setLoading] = useState(false)
  const submit = async (event) => {
    event.preventDefault()
    if (password !== confirmation) return setError('Las contraseñas no coinciden')
    setLoading(true); setError('')
    try {
      onChanged(await authRequest('/api/auth/change-password', {
        token, method: 'POST', body: JSON.stringify({ password }),
      }))
    } catch (requestError) {
      setError(requestError.message)
    } finally {
      setLoading(false)
    }
  }
  return (
    <main className="login-page">
      <section className="password-card">
        <h1>Cree una nueva contraseña</h1>
        <p>La clave temporal debe cambiarse antes de continuar.</p>
        <form onSubmit={submit} className="login-form">
          <label>Nueva contraseña<input type="password" minLength="8" value={password} onChange={(event) => setPassword(event.target.value)} required /></label>
          <label>Confirmar contraseña<input type="password" minLength="8" value={confirmation} onChange={(event) => setConfirmation(event.target.value)} required /></label>
          {error && <div className="auth-alert auth-alert-error">{error}</div>}
          <button className="auth-primary-button" disabled={loading}>{loading ? 'Guardando…' : 'Guardar contraseña'}</button>
          <button type="button" className="auth-link-button" onClick={onLogout}>Cerrar sesión</button>
        </form>
      </section>
    </main>
  )
}

function UserAdmin({ token, currentUser }) {
  const [users, setUsers] = useState([])
  const [form, setForm] = useState(EMPTY_USER)
  const [editingId, setEditingId] = useState(null)
  const [error, setError] = useState('')
  const [notice, setNotice] = useState('')
  const [temporaryPassword, setTemporaryPassword] = useState('')
  const [loading, setLoading] = useState(true)
  const [formOpen, setFormOpen] = useState(false)

  const loadUsers = useCallback(async () => {
    setLoading(true); setError('')
    try {
      const data = await authRequest('/api/admin/users', { token })
      setUsers(data.items || [])
    } catch (requestError) {
      setError(requestError.message)
    } finally {
      setLoading(false)
    }
  }, [token])

  useEffect(() => {
    let active = true
    authRequest('/api/admin/users', { token })
      .then((data) => { if (active) setUsers(data.items || []) })
      .catch((requestError) => { if (active) setError(requestError.message) })
      .finally(() => { if (active) setLoading(false) })
    return () => { active = false }
  }, [token])

  useEffect(() => {
    if (!formOpen) return undefined
    const closeOnEscape = (event) => { if (event.key === 'Escape') setFormOpen(false) }
    document.addEventListener('keydown', closeOnEscape)
    document.body.classList.add('modal-open')
    return () => {
      document.removeEventListener('keydown', closeOnEscape)
      document.body.classList.remove('modal-open')
    }
  }, [formOpen])

  const closeForm = () => { setForm(EMPTY_USER); setEditingId(null); setFormOpen(false); setError('') }
  const create = () => { setForm(EMPTY_USER); setEditingId(null); setError(''); setFormOpen(true) }
  const edit = (user) => {
    setEditingId(user.id)
    setForm({ ...EMPTY_USER, ...user, password: '' })
    setError('')
    setFormOpen(true)
  }
  const submit = async (event) => {
    event.preventDefault(); setError(''); setNotice(''); setTemporaryPassword('')
    try {
      const payload = { ...form }
      if (editingId || !payload.password) delete payload.password
      const data = await authRequest(editingId ? `/api/admin/users/${editingId}` : '/api/admin/users', {
        token, method: editingId ? 'PUT' : 'POST', body: JSON.stringify(payload),
      })
      if (data.temporary_password) setTemporaryPassword(data.temporary_password)
      setNotice(data.message)
      setForm(EMPTY_USER); setEditingId(null); setFormOpen(false)
      await loadUsers()
    } catch (requestError) {
      setError(requestError.message)
    }
  }
  const resetPassword = async (user) => {
    if (!window.confirm(`¿Restablecer la contraseña de ${user.nombre_usuario}?`)) return
    setError(''); setNotice(''); setTemporaryPassword('')
    try {
      const data = await authRequest(`/api/admin/users/${user.id}/reset-password`, { token, method: 'POST' })
      setTemporaryPassword(data.temporary_password)
      setNotice(data.message)
      await loadUsers()
    } catch (requestError) { setError(requestError.message) }
  }
  const remove = async (user) => {
    if (!window.confirm(`¿Eliminar definitivamente al usuario ${user.nombre_usuario}?`)) return
    setError(''); setNotice('')
    try {
      const data = await authRequest(`/api/admin/users/${user.id}`, { token, method: 'DELETE' })
      setNotice(data.message)
      await loadUsers()
    } catch (requestError) { setError(requestError.message) }
  }

  return (
    <main className="users-page">
      <div className="users-heading"><div><span>Administración</span><h1>Usuarios</h1><p>Gestione el acceso al sistema y restablezca contraseñas.</p></div><div className="users-heading-actions"><button type="button" className="auth-primary-button" onClick={create}>+ Nuevo usuario</button><div className="users-count">{users.length}<small>usuarios</small></div></div></div>
      {!formOpen && error && <div className="auth-alert auth-alert-error users-page-alert">{error}</div>}
      {notice && <div className="auth-alert auth-alert-success users-page-alert">{notice}</div>}
      {temporaryPassword && <div className="temporary-password users-page-alert"><span>Contraseña temporal</span><strong>{temporaryPassword}</strong><button type="button" onClick={() => navigator.clipboard.writeText(temporaryPassword)}>Copiar</button><p>Guárdela ahora: solo se mostrará una vez.</p></div>}
      <section className="users-table-card">
        {loading ? <div className="users-empty">Cargando usuarios…</div> : (
          <div className="users-table-wrap"><table className="users-table"><thead><tr><th>Usuario</th><th>Nombre</th><th>Correo</th><th>Rol</th><th>Tipo</th><th>Estado</th><th>Acciones</th></tr></thead><tbody>
            {users.map((user) => <tr key={user.id}><td><strong>{user.nombre_usuario}</strong>{user.debe_cambiar_password && <small>Cambio de clave pendiente</small>}</td><td>{user.nombre} {user.apellido}</td><td>{user.correo}</td><td><span className={`role-badge role-${user.rol}`}>{user.rol}</span></td><td>{user.tipo_usuario === 'provincial' ? 'Provincial' : 'Nacional'}</td><td><span className={`status-badge ${user.activo ? 'status-active' : 'status-inactive'}`}>{user.activo ? 'Activo' : 'Inactivo'}</span></td><td><div className="user-actions"><button onClick={() => edit(user)}>Editar</button><button onClick={() => resetPassword(user)}>Resetear clave</button><button className="danger" disabled={user.id === currentUser.id} onClick={() => remove(user)}>Eliminar</button></div></td></tr>)}
          </tbody></table></div>
        )}
      </section>
      {formOpen && (
        <div className="user-modal-backdrop" role="presentation" onMouseDown={(event) => { if (event.target === event.currentTarget) closeForm() }}>
          <section className="user-modal" role="dialog" aria-modal="true" aria-labelledby="user-modal-title">
            <header className="user-modal-header"><div><span>{editingId ? 'Actualizar acceso' : 'Nuevo acceso'}</span><h2 id="user-modal-title">{editingId ? 'Editar usuario' : 'Crear usuario'}</h2></div><button type="button" className="user-modal-close" onClick={closeForm} aria-label="Cerrar">×</button></header>
            <form className="user-form" onSubmit={submit}>
              <label>Nombre<input value={form.nombre} onChange={(event) => setForm({ ...form, nombre: event.target.value })} autoFocus required /></label>
              <label>Apellido<input value={form.apellido} onChange={(event) => setForm({ ...form, apellido: event.target.value })} required /></label>
              <label>Nombre de usuario<input value={form.nombre_usuario} onChange={(event) => setForm({ ...form, nombre_usuario: event.target.value })} minLength="3" required /></label>
              <label>Correo<input type="email" value={form.correo} onChange={(event) => setForm({ ...form, correo: event.target.value })} required /></label>
              <label>Rol<select value={form.rol} onChange={(event) => setForm({ ...form, rol: event.target.value })}><option value="usuario">Usuario</option><option value="administrador">Administrador</option></select></label>
              <label>Tipo de usuario<select value={form.tipo_usuario || 'nacional'} onChange={(event) => setForm({ ...form, tipo_usuario: event.target.value })}><option value="nacional">Nacional (SITREP nacional y provincial)</option><option value="provincial">Provincial (solo SITREP provincial)</option></select></label>
              {!editingId && <label>Contraseña temporal <span>(opcional)</span><input type="password" minLength="8" value={form.password} onChange={(event) => setForm({ ...form, password: event.target.value })} placeholder="Se generará automáticamente" /></label>}
              <label className="user-active-field"><input type="checkbox" checked={form.activo} onChange={(event) => setForm({ ...form, activo: event.target.checked })} /> Usuario activo</label>
              {error && <div className="auth-alert auth-alert-error user-modal-error">{error}</div>}
              <footer className="user-modal-actions"><button type="button" className="auth-secondary-button" onClick={closeForm}>Cancelar</button><button className="auth-primary-button">{editingId ? 'Guardar cambios' : 'Crear usuario'}</button></footer>
            </form>
          </section>
        </div>
      )}
    </main>
  )
}

function DriveAdmin({ token, user }) {
  const query = new URLSearchParams(window.location.search)
  const oauthResult = query.get('google_drive')
  const oauthMessage = query.get('message')
  const [status, setStatus] = useState(null)
  const [error, setError] = useState(oauthResult === 'error' ? (oauthMessage || 'No se pudo conectar Google Drive') : '')
  const [notice, setNotice] = useState(oauthResult === 'connected' ? 'El servidor quedó conectado y listo para guardar los SitRep.' : '')
  const [loading, setLoading] = useState(true)
  const [running, setRunning] = useState(false)
  const [progress, setProgress] = useState(null)
  const [generatedFiles, setGeneratedFiles] = useState([])
  const [provincialEnabled, setProvincialEnabled] = useState(true)
  const [nationalEnabled, setNationalEnabled] = useState(true)
  const [selectedProvinces, setSelectedProvinces] = useState(() => ECUADOR_PROVINCES.map((province) => province.name))
  // Inicio del evento El Niño: fecha de inicio por defecto de los SITREP.
  const [desde, setDesde] = useState('2026-08-29T00:00')
  const [hasta, setHasta] = useState(() => toDateTimeInput(new Date()))

  const sortedProvinces = [...ECUADOR_PROVINCES].sort((left, right) => left.name.localeCompare(right.name, 'es'))
  const selectedProvinceSet = new Set(selectedProvinces)
  const totalPdfs = (provincialEnabled ? selectedProvinces.length : 0) + (nationalEnabled ? 1 : 0)
  const canGenerate = status?.configured && totalPdfs > 0 && desde && hasta && new Date(desde) <= new Date(hasta) && !running

  useEffect(() => {
    let active = true
    authRequest('/api/google-drive/status', { token })
      .then((data) => { if (active) setStatus(data) })
      .catch((requestError) => { if (active) setError(requestError.message) })
      .finally(() => { if (active) setLoading(false) })
    if (oauthResult) window.history.replaceState({}, '', window.location.pathname)
    return () => { active = false }
  }, [token, oauthResult])

  const toggleProvince = (provinceName) => {
    setSelectedProvinces((current) => current.includes(provinceName)
      ? current.filter((name) => name !== provinceName)
      : [...current, provinceName])
  }

  const selectAll = () => {
    setProvincialEnabled(true)
    setNationalEnabled(true)
    setSelectedProvinces(ECUADOR_PROVINCES.map((province) => province.name))
  }

  const selectNationalOnly = () => {
    setProvincialEnabled(false)
    setNationalEnabled(true)
  }

  const prepareGeneration = async () => {
    setError('')
    if (!totalPdfs) return setError('Seleccione al menos un SitRep para generar.')
    if (!desde || !hasta || new Date(desde) > new Date(hasta)) return setError('El rango de fechas no es válido.')
    if (!status?.connected) {
      return setError('Google Drive no está configurado en el servidor. Revise las credenciales del backend.')
    }
    setRunning(true)
    setGeneratedFiles([])
    setProgress({ current: 0, total: totalPdfs, label: '', phase: 'starting', results: [] })
    setNotice('Generación iniciada. No cierre esta pestaña hasta que termine.')
    try {
      const provinces = provincialEnabled
        ? ECUADOR_PROVINCES.filter((province) => selectedProvinceSet.has(province.name))
        : []
      const results = await generateAndUploadSitrepBatch({
        provinces,
        includeNational: nationalEnabled,
        desde,
        hasta,
        token,
        analystName: `${user?.nombre || ''} ${user?.apellido || ''}`.trim(),
        analystEmail: user?.correo || '',
        onProgress: (nextProgress) => {
          setProgress({ ...nextProgress, results: [...nextProgress.results] })
          setGeneratedFiles([...nextProgress.results])
        },
      })
      setGeneratedFiles(results)
      setNotice(`Proceso completado: ${results.length} PDF${results.length === 1 ? '' : 's'} guardado${results.length === 1 ? '' : 's'} en Google Drive.`)
    } catch (generationError) {
      setError(`La generación se detuvo: ${generationError.message}`)
    } finally {
      setRunning(false)
    }
  }

  return (
    <main className="drive-page">
      {error && <div className="auth-alert auth-alert-error drive-alert">{error}</div>}
      {notice && <div className="auth-alert auth-alert-success drive-alert">{notice}</div>}
      {!loading && !status?.configured && <div className="auth-alert auth-alert-error drive-alert">Google Drive no está configurado en el servidor.</div>}
      <section className="generator-card">
        <header className="generator-header">
          <div><span>Generación automática</span><h2>¿Qué SitRep desea producir?</h2><p>Los provinciales se procesarán primero y el nacional siempre se ejecutará al final.</p></div>
          <div className="generator-total"><strong>{totalPdfs}</strong><span>PDF{totalPdfs === 1 ? '' : 'S'}</span></div>
        </header>

        <div className="generator-presets">
          <button type="button" onClick={selectAll}>Todas + nacional</button>
          <button type="button" onClick={selectNationalOnly}>Solo nacional</button>
          <button type="button" onClick={() => { setProvincialEnabled(false); setNationalEnabled(false) }}>Limpiar</button>
        </div>

        <div className="generator-period">
          <label>Fecha inicial<input type="datetime-local" value={desde} onChange={(event) => setDesde(event.target.value)} /></label>
          <label>Fecha de corte<input type="datetime-local" value={hasta} onChange={(event) => setHasta(event.target.value)} /></label>
        </div>

        <div className={`generator-target ${provincialEnabled ? 'selected' : ''}`}>
          <label className="generator-target-heading">
            <input type="checkbox" checked={provincialEnabled} onChange={(event) => setProvincialEnabled(event.target.checked)} />
            <span><strong>SitRep provinciales</strong><small>{selectedProvinces.length} provincias seleccionadas</small></span>
          </label>
          <details className={`batch-province-select ${!provincialEnabled ? 'disabled' : ''}`}>
            <summary><span>{selectedProvinces.length === ECUADOR_PROVINCES.length ? 'Todas las provincias' : selectedProvinces.length ? `${selectedProvinces.length} provincias` : 'Seleccione provincias'}</span><b>⌄</b></summary>
            <div className="batch-province-menu">
              <div className="batch-province-actions"><button type="button" onClick={() => setSelectedProvinces(ECUADOR_PROVINCES.map((province) => province.name))}>Marcar todas</button><button type="button" onClick={() => setSelectedProvinces([])}>Ninguna</button></div>
              <div className="batch-province-grid">
                {sortedProvinces.map((province) => <label key={province.id}><input type="checkbox" checked={selectedProvinceSet.has(province.name)} onChange={() => toggleProvince(province.name)} /><span>{province.name}</span></label>)}
              </div>
            </div>
          </details>
        </div>

        <label className={`generator-target national-target ${nationalEnabled ? 'selected' : ''}`}>
          <span className="generator-target-heading"><input type="checkbox" checked={nationalEnabled} onChange={(event) => setNationalEnabled(event.target.checked)} /><span><strong>SitRep nacional</strong><small>Se genera después de terminar los provinciales</small></span></span>
          <span className="national-badge">ECUADOR</span>
        </label>

        <div className="panic-zone">
          <p>{running && progress ? `${progress.phase === 'uploaded' ? 'Subido' : 'Generando'} ${progress.current} de ${progress.total}: ${progress.label}` : loading ? 'Verificando el almacenamiento…' : `${totalPdfs} documento${totalPdfs === 1 ? '' : 's'} listo${totalPdfs === 1 ? '' : 's'} para la cola de generación`}</p>
          {running && progress && <div className="generation-progress"><span style={{ width: `${Math.max(2, ((progress.current - (progress.phase === 'uploaded' ? 0 : 0.5)) / progress.total) * 100)}%` }} /></div>}
          <button type="button" className="panic-generate-button" onClick={prepareGeneration} disabled={!canGenerate || loading}><span>{running ? `${progress?.current || 0} / ${progress?.total || totalPdfs}` : 'GENERAR'}</span><small>{running ? 'PROCESANDO PDF' : 'SITREP PDF'}</small></button>
        </div>
        {generatedFiles.length > 0 && <div className="generated-files"><h3>Archivos guardados</h3><ul>{generatedFiles.map((file) => <li key={file.id || file.filename}><span>✓ {file.territory}</span>{file.webViewLink && <a href={file.webViewLink} target="_blank" rel="noreferrer">Abrir PDF</a>}</li>)}</ul></div>}
      </section>
    </main>
  )
}

export default function AuthApp() {
  const [token, setToken] = useState(() => localStorage.getItem(AUTH_TOKEN_KEY) || '')
  const [user, setUser] = useState(null)
  const [checking, setChecking] = useState(Boolean(token))
  const [view, setView] = useState(() => new URLSearchParams(window.location.search).has('google_drive') ? 'drive' : 'reports')
  const [bulletinSelection, setBulletinSelection] = useState(null)
  const [bulletinsVersion, setBulletinsVersion] = useState(0)

  const logout = useCallback(() => {
    localStorage.removeItem(AUTH_TOKEN_KEY); setToken(''); setUser(null); setView('reports')
  }, [])
  useEffect(() => {
    if (!token) return undefined
    authRequest('/api/auth/me', { token }).then((data) => setUser(data.user)).catch(logout).finally(() => setChecking(false))
    return undefined
  }, [token, logout])
  const acceptSession = (data) => {
    localStorage.setItem(AUTH_TOKEN_KEY, data.token); setToken(data.token); setUser(data.user); setChecking(false)
  }
  if (checking) return <div className="auth-loading"><div className="auth-spinner" /><span>Validando sesión…</span></div>
  if (!token || !user) return <LoginPage onLogin={acceptSession} />
  if (user.debe_cambiar_password) return <ChangePasswordPage token={token} onChanged={acceptSession} onLogout={logout} />
  return (
    <div className="authenticated-shell">
      <header className="session-bar"><button className="session-brand" onClick={() => setView('reports')}>SITREP <span>Automate</span></button><nav><button className={view === 'reports' ? 'active' : ''} onClick={() => setView('reports')}>Reportes</button>{user.rol === 'administrador' && <><button className={view === 'drive' ? 'active' : ''} onClick={() => setView('drive')}>Generación automática</button><button className={view === 'bulletins' ? 'active' : ''} onClick={() => setView('bulletins')}>Boletines INAMHI</button><button className={view === 'users' ? 'active' : ''} onClick={() => setView('users')}>Administrar usuarios</button></>}</nav><div className="session-user"><div><strong>{user.nombre} {user.apellido}</strong><span>{user.nombre_usuario}</span></div><button onClick={logout}>Cerrar sesión</button></div></header>
      {view === 'users' && user.rol === 'administrador' && <UserAdmin token={token} currentUser={user} />}
      {view === 'drive' && user.rol === 'administrador' && <DriveAdmin token={token} user={user} />}
      {view === 'bulletins' && user.rol === 'administrador' && (
        <HydroBulletinPage
          token={token}
          onBack={() => setView('reports')}
          onUse={(id) => { setBulletinSelection({ id, at: Date.now() }); setView('reports') }}
          onChanged={() => setBulletinsVersion((version) => version + 1)}
        />
      )}
      {/* Reportes queda montado al cambiar de página para no perder la consulta. */}
      <div hidden={view !== 'reports' && user.rol === 'administrador'}>
        <App user={user} bulletinSelection={bulletinSelection} bulletinsVersion={bulletinsVersion} />
      </div>
    </div>
  )
}

