import asyncio, subprocess
from playwright.async_api import async_playwright
FAKE_APP = "export function initializeApp(c){return {c}}"
FAKE_AUTH = """
let user=null, listeners=[];
const auth={ get currentUser(){return user} };
export function getAuth(){ return auth }
export function onAuthStateChanged(a,f){ listeners.push(f); setTimeout(()=>f(user),0) }
export async function signInWithEmailAndPassword(a,email,pass){
  if(pass!=='clave123'){ const e=new Error('x'); e.code='auth/invalid-credential'; throw e }
  user={email, getIdToken:()=>Promise.resolve('tok:'+email)}; listeners.forEach(f=>f(user)); return {user}
}
export async function signOut(){ user=null; listeners.forEach(f=>f(null)) }
export async function sendPasswordResetEmail(){}
"""
async def main():
    srv = subprocess.Popen(['node','/home/claude/crm-vercel/test/gas_server.js'], stdout=subprocess.PIPE)
    srv.stdout.readline()
    try:
        async with async_playwright() as p:
            b = await p.chromium.launch()
            pg = await b.new_page(viewport={'width':420,'height':900})
            errs=[]
            pg.on('pageerror',lambda e:errs.append(str(e)))
            await pg.route('**/firebase-app.js', lambda r: r.fulfill(body=FAKE_APP, content_type='text/javascript'))
            await pg.route('**/firebase-auth.js', lambda r: r.fulfill(body=FAKE_AUTH, content_type='text/javascript'))
            await pg.goto('http://localhost:3112/')
            await pg.wait_for_selector('#login:not(.hide)'); print('login visible: OK')
            await pg.fill('#lgEmail','jarod@gmail.com'); await pg.fill('#lgPass','mala'); await pg.click('#lgBtn')
            await pg.wait_for_function("document.getElementById('lgErr').textContent.length>0")
            print('clave mala:', await pg.inner_text('#lgErr'))
            await pg.fill('#lgEmail','intruso@gmail.com'); await pg.fill('#lgPass','clave123'); await pg.click('#lgBtn')
            await pg.wait_for_function("document.getElementById('lgErr').textContent.includes('acceso')")
            print('intruso:', await pg.inner_text('#lgErr'), '| login visible:', await pg.is_visible('#login'))
            await pg.fill('#lgEmail','jarod@gmail.com'); await pg.fill('#lgPass','clave123'); await pg.click('#lgBtn')
            await pg.wait_for_selector('#ctl .prog', timeout=8000)
            print('entró; usuario:', await pg.inner_text('#user'))
            await pg.click('[data-go=cola]')
            print('cola:', await pg.locator('.qc b').all_inner_texts())
            await pg.locator('.qc >> nth=0').locator('[data-cq="0"]').click()
            await pg.wait_for_selector('#toast.show'); print('toast:', await pg.inner_text('#toast'))
            await pg.click('nav [data-v=rep]'); await pg.select_option('#repType','cierre'); await pg.click('#repGen')
            await pg.wait_for_function("document.getElementById('repTxt').value.length>50")
            t = await pg.input_value('#repTxt'); print('reporte extendido:', 'Indicadores del día' in t, [l for l in t.split('\n') if l.startswith('* Intentos')])
            await pg.click('#logoutBtn'); await pg.wait_for_selector('#login:not(.hide)'); print('logout OK')
            print('ERRORES JS:', errs)
            await b.close()
    finally:
        srv.terminate()
asyncio.run(main())
