import asyncio, subprocess, pathlib, time
from playwright.async_api import async_playwright
ROOT = pathlib.Path(__file__).resolve().parent
FAKE_APP = "export function initializeApp(c){return {c}}"
FAKE_AUTH = """
let user=null, ls=[];
const auth={ get currentUser(){return user} };
export function getAuth(){ return auth }
export function onAuthStateChanged(a,f){ ls.push(f); setTimeout(()=>f(user),0) }
export async function signInWithEmailAndPassword(a,email,pass){
  if(pass!=='clave123'){ const e=new Error('x'); e.code='auth/invalid-credential'; throw e }
  user={email}; ls.forEach(f=>f(user)); return {user}
}
export async function signOut(){ user=null; ls.forEach(f=>f(null)) }
export async function sendPasswordResetEmail(){}
"""
FS = (ROOT/'fake_fs.js').read_text() + "\nexport function getFirestore(){return {}}\n"
CSV = ("Fecha de creación,Nombre,Correo electrónico,Origen,Canal,Etapa,Propietario,Etiquetas,Teléfono,Número de WhatsApp\n"
       "12/08/2026 1:14am,Ana Pérez,ana@x.com,Meta,Facebook,Registrado,Unassigned,ad_id.1,505111,505111\n"
       "12/07/2026 3:00pm,Luis Gómez,,Orgánica,,Por agendar,Mike,,505222,\n")
def mk(body):
    return lambda route, *_: route.fulfill(body=body, content_type='text/javascript')
async def main():
    srv = subprocess.Popen(['node',str(ROOT/'serve.js')], stdout=subprocess.PIPE)
    srv.stdout.readline()
    try:
        async with async_playwright() as p:
            b = await p.chromium.launch(args=['--no-proxy-server'])
            pg = await b.new_page(viewport={'width':420,'height':900})
            errs=[]; pg.on('pageerror',lambda e:errs.append(str(e))); pg.on('dialog',lambda d:(print('dialog:',d.message.replace('\n',' | ')),asyncio.ensure_future(d.accept())))
            for name,body in [('firebase-app.js',FAKE_APP),('firebase-auth.js',FAKE_AUTH),('firebase-firestore.js',FS)]:
                await pg.route('**/'+name, mk(body))
            pg.on('requestfailed',lambda r:print('FAIL',r.url)); pg.on('console',lambda m:print('console',m.text)); await pg.goto('http://127.0.0.1:3113/',wait_until='commit')
            await pg.wait_for_selector('#login:not(.hide)'); print('login visible: OK')
            await pg.fill('#lgEmail','jarod@gmail.com'); await pg.fill('#lgPass','mala'); await pg.click('#lgBtn')
            await pg.wait_for_function("document.getElementById('lgErr').textContent.length>0")
            print('clave mala:', await pg.inner_text('#lgErr'))
            await pg.fill('#lgPass','clave123'); await pg.click('#lgBtn')
            await pg.wait_for_selector('#loading.hide', state='attached', timeout=8000)
            print('entró; usuario:', await pg.inner_text('#user'))
            await pg.set_input_files('#impFile', files=[{'name':'leads.csv','mimeType':'text/csv','buffer':CSV.encode()}])
            await pg.wait_for_selector('#ctl .prog', timeout=8000)
            await pg.click('[data-go=cola]')
            print('cola:', await pg.locator('.qc b').all_inner_texts())
            await pg.locator('.qc >> nth=0').locator('[data-cq="0"]').click()
            await pg.wait_for_selector('#toast.show'); print('toast:', await pg.inner_text('#toast'))
            await pg.click('nav [data-v=rep]'); await pg.select_option('#repType','cierre'); await pg.click('#repGen')
            await pg.wait_for_function("document.getElementById('repTxt').value.length>50")
            t = await pg.input_value('#repTxt'); print('reporte:', [l for l in t.split('\n') if 'Intentos' in l or 'Total' in l])
            await pg.click('#logoutBtn'); await pg.wait_for_selector('#login:not(.hide)'); print('logout OK')
            print('ERRORES JS:', errs)
            await b.close()
    finally:
        srv.terminate()
asyncio.run(main())
