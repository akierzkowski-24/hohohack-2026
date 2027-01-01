// node contrib/e2e-to-be-accessible/rules/content.test.mjs   Every rule on a bad page and on good twins of it.
import assert from 'node:assert/strict';
import { createServer } from 'node:http';
import { createRequire } from 'node:module';
import { rules, siteRules, collectPageInfo } from './content.mjs';

const { chromium } = createRequire(new URL('../../../package.json', import.meta.url))('playwright-core');
const PNG = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==', 'base64');
const EN = 'The order you made is on its way to you and it will be with you by the end of the week. You can follow it from your account, and if there is a problem with it we will write to you at the address that you gave us when you signed up for the shop.';
const PL = 'Zamówienie jest już w drodze i będzie u ciebie do końca tygodnia. Możesz je śledzić na swoim koncie, a jeśli coś się z nim stanie, napiszemy do ciebie na adres, który podałeś przy zakładaniu konta. Nie musisz nic robić, bo o wszystkim powiemy ci w wiadomości.';
const DE = 'Die Bestellung ist auf dem Weg zu dir und wird bis zum Ende der Woche bei dir sein. Du kannst sie in deinem Konto verfolgen, und wenn es ein Problem gibt, schreiben wir dir an die Adresse, die du uns bei der Anmeldung gegeben hast.';
const FR = 'La commande est en route et elle sera chez vous avant la fin de la semaine. Vous pouvez la suivre dans votre compte, et si nous avons un problème avec elle, nous vous écrirons à cette adresse.';
const ES = 'El pedido está en camino y llegará a tu casa antes de que termine la semana. Puedes seguirlo desde tu cuenta, y si hay un problema con él te escribiremos a la dirección que nos diste.';
const IT = 'Il tuo ordine è in viaggio e sarà da te entro la fine della settimana. Puoi seguirlo dal tuo account e, se ci sono problemi, ti scriviamo noi all’indirizzo che ci hai dato quando ti sei registrato.';
const UK = 'Ваше замовлення вже в дорозі і буде у вас до кінця тижня. Ви можете стежити за ним у своєму кабінеті, а якщо з ним щось станеться, ми напишемо вам на адресу, яку ви вказали.';
const page = (body, { lang = 'en', title = 'Orders - Fern Shop', head = '' } = {}) => `<!doctype html><html lang="${lang}"><head><meta charset=utf-8><title>${title}</title>${head}</head><body><main>${body}</main></body></html>`;
const box = 'style="width:200px;height:120px"';
const form = (fields, script = '', attrs = 'novalidate') => page(`<h1>Orders</h1><form method=post action=/send ${attrs}>${fields}<button>Send order</button></form><script>const f=document.forms[0];${script}</script>`);
const email = (more = '', after = '') => `<div><label for=e>Email</label><input id=e name=e type=email ${more}>${after}</div>`;
const onSubmit = (code) => `f.onsubmit=(ev)=>{ev.preventDefault();const e=document.getElementById('e');if(!/@/.test(e.value)){${code}}}`;
const day = (reason) => form('<div><label for=e>Pickup date</label><input id=e placeholder="YYYY-MM-DD" aria-describedby=m><p id=m role=alert></p></div>', `f.onsubmit=(ev)=>{ev.preventDefault();const d=new Date(e.value);m.textContent=!/^\\d{4}-\\d\\d-\\d\\d$/.test(e.value)||isNaN(d)?'Enter the pickup date as YYYY-MM-DD, for example 2031-05-20':d.getDay()%6?'':${reason}}`);
const later = (code, minutes) => `<h1>Orders</h1><form><label>Notes <textarea id=n></textarea></label><button>Save</button></form><script>setTimeout(()=>{${code}},${minutes}*60000)</script>`;
const grid = (cells) => `<div style="display:grid;grid-template-columns:200px 200px 200px">${cells}</div>`;

// [rule, what, bad page, certainty, criterion, good pages...]
const CASES = [
  ['fake-structure', 'heading with nothing in it', page('<h1>Shop</h1><h2></h2><p>Ferns for shade</p>'), 'fail', '1.3.1', page('<h1><a href=/ title="Fern Shop"></a></h1><p>Ferns for shade</p>')],
  ['state-lies', 'search field open from the start', page('<label>From <input role=combobox aria-expanded=true aria-controls=l></label><ul role=listbox id=l hidden><li role=option>Leeds</li></ul>'), 'fail', '4.1.2',
    page('<label>From <input role=combobox aria-expanded=true aria-controls=l></label><ul role=listbox id=l><li role=option>Leeds</li></ul>'), page('<button aria-expanded=false aria-controls=l>Menu</button><ul id=l hidden><li>Leeds</li></ul>'), page('<button aria-expanded=true aria-controls=l>Menu</button><div id=l style="height:0"><p>Leeds</p></div>')],
  ['no-paste', 'password that refuses a paste', page('<label>Password <input type=password onpaste="return false"></label>'), 'fail', '3.3.8',
    page('<label>Password <input type=password></label>'), page('<form><input autocomplete=one-time-code aria-label="Digit 1" onpaste="event.preventDefault();this.value=2;this.nextElementSibling.value=7"><input aria-label="Digit 2"></form>')],
  ['captcha', 'letters in a picture', page('<img src="/captcha.png" alt="Letters" width=200 height=60><label>Type the letters <input></label>'), 'review', '3.3.8',
    page('<iframe title=recaptcha src="/recaptcha/api2/anchor?size=invisible" width=200 height=60></iframe>')],
  ['aria-wiring', 'dialog named by nothing', page('<div role=dialog aria-labelledby=nope><p>Delete it?</p></div>'), 'fail', '4.1.2',
    page('<div role=dialog aria-labelledby=t><h2 id=t>Delete it?</h2></div><div role=dialog aria-label=Filters>x</div>')],
  ['aria-wiring', 'invalid field whose message is empty', page('<label>Email <input aria-invalid=true aria-describedby=m></label><p id=m></p>'), 'fail', '3.3.1',
    page('<label>Email <input aria-invalid=true aria-describedby=m></label><p id=m>Enter an email with an @</p>'), page('<label>Email <input aria-describedby=m></label><p id=m></p>')],
  ['aria-wiring', 'hint not tied', page('<div><label for=p>Password</label><input id=p aria-describedby=hint><p id=hnt>At least 12 characters</p></div>'), 'fail', '1.3.1',
    page('<div><label for=p>Password</label><input id=p aria-describedby=hint><p id=hint>At least 12 characters</p></div><button aria-expanded=false aria-controls=lazy>Menu</button>')],
  ['aria-wiring', 'two fields with one id', page('<label for=a>Home street</label><input id=a><label for=a>Work street</label><input id=a>'), 'fail', '1.3.1',
    page('<label for=a>Home street</label><input id=a><label for=b>Work street</label><input id=b><svg id=i></svg><svg id=i></svg>')],
  ['aria-wiring', 'label tied to the wrong field', page('<div><label for=b>Phone</label><input id=a aria-label=x></div><div><label for=b>City</label><input id=b></div>'), 'fail', '1.3.1',
    page('<div><label for=a>Phone</label><input id=a></div><div><label for=b>City</label><input id=b></div>')],
  ['group-name', 'yes and no without the question', page('<div><p>Do you need a gift box?</p><label><input type=radio name=g>Yes</label><label><input type=radio name=g>No</label></div>'), 'fail', '1.3.1',
    page('<fieldset><legend>Do you need a gift box?</legend><label><input type=radio name=g>Yes</label><label><input type=radio name=g>No</label></fieldset>'),
    page('<div role=radiogroup aria-labelledby=q><p id=q>Do you need a gift box?</p><label><input type=radio name=g>Yes</label><label><input type=radio name=g>No</label></div>'),
    page('<div><label><input type=radio name=g>Send as a gift</label><label><input type=radio name=g>Send without a box</label></div>')],
  ['fake-structure', 'typed bullets', page('<div><p>• Fresh bread</p><p>• Goat cheese</p><p>• Red apples</p></div>'), 'fail', '1.3.1',
    page('<ul><li>• Fresh bread</li><li>• Goat cheese</li><li>• Red apples</li></ul><p>Bread • Cheese • Apples</p><p>- Hello, he said.</p>')],
  ['fake-structure', 'typed bullets and br', page('<p>• Fresh bread<br>• Goat cheese<br>• Red apples</p>'), 'fail', '1.3.1', page('<p>12 High Street<br>London<br>N1 2AB</p>')],
  ['fake-structure', 'table of boxes', page(grid(['Plan', 'Users', 'Price'].map((t) => `<b>${t}</b>`).join('') + ['Small', '5', '$10', 'Large', '50', '$90'].map((t) => `<span>${t}</span>`).join(''))), 'fail', '1.3.1',
    page('<table><tr><th>Plan<th>Users<th>Price<tr><td>Small<td>5<td>$10<tr><td>Large<td>50<td>$90</table>'),
    page(grid(['Bread', 'Cheese', 'Apples', 'Pears', 'Milk', 'Eggs', 'Tea', 'Jam', 'Salt'].map((t) => `<span>${t}</span>`).join('')))],
  ['fake-structure', 'empty heading', page('<h1>Orders</h1><h2></h2><p>Text</p>'), 'fail', '1.3.1', page('<h1>Orders</h1><h2><img src=/p.png alt="Fern Shop"></h2><h2 hidden></h2>')],
  ['alt-quality', 'file name', page(`<img src=/a.png alt="DSC_0123.jpg" ${box}>`), 'fail', '1.1.1', page(`<img src=/a.png alt="Node.js" ${box}><img src=/b.png alt="" ${box}><img src=/c.png alt="Boeing 747" ${box}>`)],
  ['alt-quality', 'says "image"', page(`<img src=/a.png alt="image" ${box}>`), 'fail', '1.1.1', page(`<img src=/a.png alt="Photo of a red fern in a clay pot" ${box}>`)],
  ['alt-quality', 'the German word for picture on a German page', page(`<img src=/a.png alt="Bild" ${box}>`, { lang: 'de' }), 'fail', '1.1.1'],
  ['alt-quality', 'the name of its own file', page(`<img src=/hw-full.png alt=hw-full ${box}>`), 'fail', '1.1.1', page(`<img src=/x.png alt="Coca-Cola" ${box}><img src=/hotel.png alt="St. Moritz. Dorf" ${box}><img src=/film.png alt=S.H.I.E.L.D. ${box}>`)],
  ['alt-quality', 'a key from the code', page(`<img src=/trip.png alt=Umbrella.Web.Cache.XmlProperty ${box}>`), 'fail', '1.1.1'],
  ['alt-quality', 'one text for all products', page(['a', 'b', 'c'].map((n) => `<img src=/${n}.png alt="Product image" ${box}>`).join('')), 'fail', '1.1.1',
    page(['a', 'b', 'c'].map((n) => `<img src=/${n}.png alt="Fern ${n}" ${box}>`).join('') + `<img src=/s.png alt="Sale" ${box}><img src=/s.png alt="Sale" ${box}>`)],
  ['alt-quality', 'a name from the code for pictures that differ', page(['oak', 'elm', 'ash'].map((n) => `<img src=/award-${n}.png alt="social-avatar" ${box}>`).join('')), 'fail', '1.1.1'],
  ['alt-quality', 'an ordinary name for two pictures', page(['oak', 'elm'].map((n) => `<img src=/award-${n}.png alt="Garden award" ${box}>`).join('')), 'review', '1.1.1',
    page(`<a href=/winter><img src=/a1.png alt="Winter offer" ${box}></a><a href="/winter/?utm_source=teaser"><img src=/b2.png alt="Winter offer" ${box}></a>`)],
  ['alt-quality', 'chart marked decorative', page(`<img src=/sales-chart.png alt="" ${box}>`), 'review', '1.1.1', page(`<img src=/leaf.png alt="" ${box}>`)],
  ['alt-quality', 'picture of words', page(`<img src=/promo-banner.png alt="Winter sale, 50% off all ferns" ${box}>`), 'review', '1.4.5', page(`<img src=/fern.png alt="A fern in a clay pot" ${box}>`)],
  ...[['en', PL], ['pl', EN], ['en', DE], ['en', FR], ['en', ES], ['en', IT], ['pl', UK]].map(([lang, text]) => ['language', `page lang ${lang}, other text`, page(`<p>${text}</p>`, { lang }), text === UK ? 'fail' : 'any', text === UK ? '3.1.2' : '3.1.1']),
  ...[['pl', PL], ['de', DE], ['fr', FR], ['es', ES], ['it', IT], ['uk', UK]].map(([lang, text]) => ['language', `${lang} passage on an English page`, page(`<h1>Orders</h1><p>${EN}</p><p>${EN.replace('order', 'parcel')}</p><blockquote>${text}</blockquote>`), 'fail', '3.1.2',
    page(`<h1>Orders</h1><p>${EN}</p><blockquote lang=${lang}>${text}</blockquote>`), page(`<p>${text}</p>`, { lang })]),
  ['language', 'nothing', null, '', '', page('<h1>Orders</h1><p>Łódź, Kraków, Świnoujście</p><p>Jean-Claude Van Damme, Giuseppe Verdi, Crème brûlée</p><p>Die Hard</p><p>Haus der Kunst</p><p>IKEA PS 2014, Lidl Plus, El Al</p><p>Los Angeles, La Paz, San José</p>')],
  ['page-title', 'left from the template', page('<h1>Your orders</h1>', { title: 'React App' }), 'fail', '2.4.2', page('<h1>Your order</h1>'), page('<h1>Say hello to spring</h1>', { head: '<meta property="og:site_name" content="Fern Shop">' })],
  ['page-title', 'of another page', page(`<h1>Your basket</h1><p>${EN}</p>`, { title: 'Meet our gardeners' }), 'fail', '2.4.2', page(`<h1>Your basket</h1><p>${EN}</p>`, { title: 'Basket (2)' })],
  ['names-apart', 'vague link', page('<h1>Orders</h1><div><a href=/x>Mehr erfahren</a></div>'), 'fail', '2.4.4', page('<h1>Orders</h1><p>The spring price list for all our shops: <a href=/x>download</a></p><a href=/y>Download the price list</a>')],
  ['names-apart', 'vague link, Spanish', page('<h1>Orders</h1><div><a href=/jobs/general-staff>Infórmate</a></div>', { lang: 'es' }), 'fail', '2.4.4',
    page('<h1>Orders</h1><p>Our club gives you free parcels: <a href=/club>more information</a></p><a href=/club>More information about the club</a>')],
  ['names-apart', 'vague link in a list of the same', page('<h1>Orders</h1><div class=tiles><div><a href=/x>Discover</a></div><div><a href=/y>Discover</a></div></div>'), 'fail', '2.4.4',
    page('<h1>Orders</h1><nav><a href=/v>Visit</a> <a href=/s>Shop</a></nav><ul><li><a href=/a>Start</a></li><li><a href=/b>Prices</a></li><li><a href=/c>Info</a></li></ul><div><a href=/d>Discover</a><a href=/e>Rooms</a><a href=/f>Food</a></div><footer><a href=/g>Download</a></footer>')],
  ['names-apart', 'vague link under a heading with several of them', page('<h1>Orders</h1><section><div><h2>Winter boots</h2><a href=/x>Sprawdź</a><a href=/y>Sprawdź</a></div></section>'), 'any', '2.4.4',
    page('<h1>Orders</h1><div><div><h2>Winter boots</h2><p>Warm and dry</p><a href=/x>Sprawdź</a></div></div><div><div><h2>Bags for a ball</h2><a href=/x>Sprawdź</a></div></div>')],
  ['names-apart', 'vague link in a slide with nothing but a picture', page('<h1>Orders</h1><div role=group aria-label="Slide 2 of 12"><img alt="" src=/a.png><div><a href=/x>Dowiedz się więcej</a></div></div>'), 'fail', '2.4.4',
    page('<h1>Orders</h1><div role=group aria-label="Slide 2 of 12"><a href=/x>Psychiatrist</a><div><a href=/x>Dowiedz się więcej</a></div></div>')],
  ['names-apart', 'picture link named "icon"', page('<h1>Orders</h1><a href=/x aria-label=icon><img alt="" src=/a.png width=40 height=40></a>'), 'fail', '4.1.2', page('<h1>Orders</h1><h2><a href=/svg>SVG</a></h2><h2><a href=/icon>ICON</a></h2>')],
  ['names-apart', 'one text, two places', page('<div><a href=/a>Annual report</a></div><div><a href=/b>Annual report</a></div>'), 'review', '2.4.4', page('<div><a href=/a>Annual report</a></div><div><a href=/a>Annual report</a></div>'),
    page('<div><a href="https://www.social.example/FernShop/">Social</a></div><div><a href="http://social.example/fernshop?utm_source=footer">Social</a></div>')],
  ['names-apart', 'addresses that differ in what they ask for', page('<div><a href="/doc?id=1">Annual report</a></div><div><a href="/doc?id=2">Annual report</a></div>'), 'review', '2.4.4'],
  ['names-apart', 'placeholder heading', page('<h1>Orders</h1><h2>Lorem ipsum dolor</h2>'), 'fail', '2.4.6', page('<h1>Orders</h1><h2>Section 21 notices</h2>')],
  ['names-apart', 'two fields with one label', page('<form><div><input aria-label=Station></div><div><input aria-label=Station></div></form>'), 'fail', '3.3.2', page('<form><div><input disabled aria-hidden=true aria-label=Station></div><div><input disabled aria-hidden=true aria-label=Station></div></form>')],
  ['names-apart', 'label that says nothing', page('<label>Text field 1 <input></label>'), 'fail', '2.4.6', page('<label>Field of study <input></label><input title="Order number"><input aria-label=iPhone>')],
  ['names-apart', 'label from the code', page('<input id=user_email aria-label=user_email>'), 'fail', '3.3.2', page('<input id=e aria-label="User email">')],
  ['names-apart', 'button named by a key', page('<button aria-label=search_label_time>x</button>'), 'fail', '4.1.2', page('<a href=/r>report_2024_final</a>')],
  ['names-apart', 'icon named after its component', page('<button aria-label="Select Pill"><svg width=16 height=16></svg></button>'), 'fail', '4.1.2', page('<button aria-label="Select date"><svg width=16 height=16></svg></button><button disabled>Label</button>')],
  ['names-apart', 'icon font read out', page('<button><i>shopping_cart</i></button>'), 'fail', '4.1.2', page('<button aria-label=Basket><i aria-hidden=true>shopping_cart</i></button><button><i aria-hidden=true>shopping_cart</i> Basket</button>')],
  ['names-apart', 'two fields, one label', page('<form><label>Name <input></label><label>Name <input></label></form>'), 'fail', '2.4.6',
    page('<form><fieldset><legend>Sender</legend><label>Name <input></label></fieldset><fieldset><legend>Receiver</legend><label>Name <input></label></fieldset></form>')],
  ['instructions', 'by colour', page('<p>Click the green button to go on.</p><button style="background:green;color:#fff">Pay</button>'), 'fail', '1.3.3',
    page('<p>Click the green Pay button to go on.</p><button style="background:green;color:#fff">Pay</button><p>We sell red apples and a green box.</p>')],
  ['instructions', 'by colour, Polish', page('<p>Kliknij zielony przycisk, aby zapłacić.</p><button style="background:green;color:#fff">Dalej</button>', { lang: 'pl' }), 'fail', '1.3.3', page('<p>Kliknij zielony przycisk „Dalej”.</p><button style="background:green">Dalej</button>', { lang: 'pl' })],
  ['instructions', 'by place, German', page('<p>Klicken Sie auf den Button rechts oder drücken Sie den Knopf auf der rechten Seite.</p>', { lang: 'de' }), 'review', '1.3.3', page('<p>Klicken Sie auf „Weiter“.</p>', { lang: 'de' })],
  ['instructions', 'required in red', page('<p>Fields in red are required.</p><label style="color:#c00">Email <input></label><label>City <input></label>'), 'fail', '1.4.1',
    page('<p>Fields marked with a red * are required.</p><label>Email <span style="color:#c00">*</span> <input></label>'), page('<p>Fields in red are required.</p><label style="color:#c00">Email (required) <input></label>')],
  ['field-purpose', 'autocomplete of another field', page('<form><label>Email <input name=x1 autocomplete=tel></label></form>'), 'fail', '1.3.5', page('<form><label>Email <input name=x1 autocomplete="work email"></label><label>First name <input name=x2 autocomplete=given-name></label></form>')],
  ['field-purpose', 'purpose not said', page('<form><label>First name <input name=x1></label><label>Last name <input name=x2></label></form>'), 'fail', '1.3.5', page('<form><label>Dog name <input name=x1></label><label>Breed <input name=x2></label></form>')],
  ['field-purpose', 'visitor\'s own email', page('<label for=n>Wpisz adres email</label><input id=n name=newsletter-input>', { lang: 'pl' }), 'fail', '1.3.5',
    page('<label>Email <input type=email autocomplete=email></label><label>Phone <input autocomplete="section-a tel"></label>'), page('<label>Email of a friend <input></label><label>Company phone <input></label>')],
  ['field-purpose', 'visitor\'s own phone, switched off', page('<label>Phone number <input autocomplete=off></label>'), 'fail', '1.3.5', page('<form role=search><label>Search by postcode <input></label></form><label>Name of the fern <input></label>')],
  ['field-purpose', 'one first name', page('<label>First name <input></label>'), 'fail', '1.3.5'],
  ['field-purpose', 'email or something else', page('<label>Email or username <input></label>'), 'review', '1.3.5'],
  ['field-purpose', 'star only for eyes', page('<label for=c>City <span aria-hidden=true>*</span></label><input id=c>'), 'fail', '3.3.2', page('<label for=c>City <span aria-hidden=true>*</span></label><input id=c required>')],
  ['field-purpose', 'secret format', page('<label>Order code <input pattern="[A-Z]{3}-\\d{4}"></label>'), 'review', '3.3.2', page('<label>Order code <input pattern="[A-Z]{3}-\\d{4}" placeholder="ABC-1234"></label>')],
  ['media', 'looping video', page('<video autoplay muted loop src=/v.mp4 width=400 height=200></video>'), 'fail', '2.2.2', page('<video autoplay muted loop src=/v.mp4 width=400 height=200></video><button>Pause video</button>')],
  ['media', 'looping video that runs, with a button on it that opens the film', page('<div style="position:relative;width:400px"><video autoplay muted loop src=/v.mp4 width=400 height=200></video><button style="position:absolute;left:10px;top:10px">Play the film</button></div><script>Object.defineProperty(HTMLMediaElement.prototype,"paused",{get:()=>false})</script>'), 'fail', '2.2.2'],
  ['media', 'video without captions', page('<video controls src=/v.mp4 width=400 height=200></video>'), 'review', '1.2.2', page('<video controls src=/v.mp4 width=400 height=200><track kind=captions src=/c.vtt></video>')],
  ['media', 'looping sound', page('<audio autoplay loop src=/a.mp3></audio>'), 'fail', '1.4.2', page('<audio controls src=/a.mp3></audio><p>Transcript: hello.</p>')],
  ['form-errors', 'red border and no words', form(email(), onSubmit("e.style.border='2px solid #d00'")), 'fail', '3.3.1',
    form(email('aria-describedby=m', '<p id=m role=alert></p>'), onSubmit("e.style.border='2px solid #d00';e.setAttribute('aria-invalid','true');m.textContent='Enter an email with an @, like ann@fern.shop';e.focus()")),
    form(email('required'), '', ''),
    form(`<p id=t role=alert></p><div><input id=e placeholder="name@fern.shop"></div><label><input type=checkbox> News</label>`, onSubmit("e.setAttribute('aria-invalid','true');t.textContent='That does not look right, is an @ missing?'"))],
  ['form-errors', 'message not tied', form(email('', '<p class=err></p>'), onSubmit("document.querySelector('.err').textContent='Enter an email with an @'")), 'fail', '3.3.1',
    form(`<div id=s tabindex=-1></div>${email('', '<p id=m></p>')}`, onSubmit("m.textContent='Enter an email with an @';e.setAttribute('aria-describedby','m');s.innerHTML='<h2>There is a problem</h2><a href=#e>Enter an email with an @</a>';s.focus()"))],
  ['form-errors', 'message not announced', form(email('aria-describedby=m', '<p id=m></p>'), onSubmit("m.textContent='Enter an email with an @'")), 'fail', '4.1.3',
    form(email('aria-describedby=m', '<p id=m></p>'), onSubmit("m.textContent='Enter an email with an @';e.focus()"))],
  ['form-errors', 'message beside a field while the form waits for an answer', '', '', '',
    form(`<p role=status id=s></p>${email('', '<p id=m></p>')}`, "let busy;e.onchange=()=>{m.textContent=/@/.test(e.value)?'':'Enter an email with an @';e.setAttribute('aria-invalid',!!m.textContent);e.setAttribute('aria-describedby','m')};f.onsubmit=async(ev)=>{ev.preventDefault();if(busy)return;busy=true;await fetch('/send',{method:'POST'});s.textContent='Correct the marked fields and send again';busy=false}")],
  ['form-errors', 'says only invalid', form(email('aria-describedby=m', '<p id=m role=alert></p>'), onSubmit("m.textContent='Invalid value'")), 'fail', '3.3.3',
    form(email('aria-describedby="h m"', '<p id=h>For example ann@fern.shop</p><p id=m role=alert></p>'), onSubmit("m.textContent='Invalid value'"))],
  ['form-errors', 'refuses a good date without a reason', day("'Sorry, that pickup date is not available.'"), 'fail', '3.3.3',
    day("'We are closed at the weekend. Choose Monday to Friday, for example '+(e.placeholder)"), day("'Pick a date from Monday to Friday.'"), day("''"),
    form('<div><label for=e>Pickup day</label><input id=e type=date aria-describedby=m><p id=m role=alert></p></div>', "f.onsubmit=(ev)=>{ev.preventDefault();m.textContent=e.value?(new Date(e.value).getDay()%6?'':'The shop is shut on that day: choose Monday to Friday'):'Enter a pickup day'}")],
  ['form-errors', 'refuses a good date in a date field without a reason', form('<div><label for=e>Pickup day</label><input id=e type=date aria-describedby=m><p id=m role=alert></p></div>', "f.onsubmit=(ev)=>{ev.preventDefault();m.textContent=e.value?(new Date(e.value).getDay()%6?'':'This day is not possible'):'Enter a pickup day'}"), 'fail', '3.3.3'],
  ['form-errors', 'message for one of two fields to fill', form(`<p id=t></p>${email()}<div><label for=c>City</label><input id=c></div>`, onSubmit("t.textContent='The phrase is too short'")), 'fail', '3.3.1',
    form(`<p id=t role=alert></p>${email()}<select aria-label=In><option value=0>All</select>`, onSubmit("t.textContent='The phrase is too short'")),
    form(`<p id=t role=alert></p><div><input id=e aria-label=Finder placeholder="Search phrase"></div><div><label for=c>City</label><input id=c></div>`, onSubmit("t.textContent='The phrase is too short'"))],
  ['form-errors', 'does not say which field', form(`<p id=t role=alert></p>${email()}<div><label for=c>City</label><input id=c></div>`, onSubmit("t.textContent='Please fix the errors'")), 'fail', '3.3.1',
    form(`<p id=t role=alert></p>${email()}<div><label for=c>City</label><input id=c></div>`, onSubmit("t.textContent='Please enter an email with an @'")),
    form(`<p id=t role=alert></p>${email()}<div><label for=c>City</label><input id=c></div>`, "f.onsubmit=(ev)=>{ev.preventDefault();fetch('/send',{method:'POST',body:new FormData(f)}).catch(()=>t.textContent='An error occurred')}")],
  ['timing', 'session ends unasked', page(later("document.querySelector('main').innerHTML='<h1>Your session has expired</h1><p>Start again.</p>'", 10)), 'fail', '2.2.1',
    page(later("const d=document.createElement('div');d.setAttribute('role','alertdialog');d.innerHTML='<p>Your session will end in 2 minutes</p><button>Stay signed in</button>';document.body.append(d);setTimeout(()=>location.href='/out',120000)", 10)), page(later('0', 10))],
  ['timing', 'moves by itself', page(later("location.href='/logged-out'", 5)), 'fail', '2.2.1', page('<h1>Orders</h1><p>Nothing here moves.</p>')],
  ['timing', 'text that changes by itself', page('<h1>Orders</h1><div style="width:400px;height:100px"><p id=q>Ferns like shade</p></div><script>let i=0;(function n(){setTimeout(()=>{q.textContent=["Ferns like water","Ferns like shade"][i++%2];n()},4000)})()</script>'), 'fail', '2.2.2',
    page('<h1>Orders</h1><button>Pause</button><div style="width:400px;height:100px"><p id=q>Ferns like shade</p></div><script>let i=0;(function n(){setTimeout(()=>{q.textContent=["Ferns like water","Ferns like shade"][i++%2];n()},4000)})()</script>')],
  ['timing', 'sound from a script', page('<h1>Orders</h1><script>const a=new Audio("/a.mp3");a.loop=true;a.play().catch(()=>{})</script>'), 'fail', '1.4.2', page('<h1>Orders</h1><button onclick="new Audio(\'/a.mp3\').play()">Play</button>')],
];

const nav = (items) => `<header><nav aria-label=Main>${items.map(([name, href]) => `<a href=${href}>${name}</a> `).join('')}</nav></header>`;
const MENU = [['Shop', '/shop'], ['Gardens', '/gardens'], ['Prices', '/prices'], ['Stores', '/stores']];
const FOOT = '<footer><a href=/contact>Contact us</a></footer>';
const SITE = { // two or three pages each: [bad, good]
  'nav-order': [[nav(MENU), nav([MENU[1], MENU[0], MENU[2], MENU[3]])], [nav(MENU), nav([...MENU.slice(0, 2), ['New', '/new'], ...MENU.slice(2)])]],
  'same-name': [[nav([...MENU, ['Questions', '/faq']]), nav([...MENU, ['Knowledge base', '/faq']])], [nav([...MENU, ['Basket (0)', '/b']]), nav([...MENU, ['Basket (2)', '/b']])]],
  'help-place': [[nav(MENU) + FOOT, nav([...MENU, ['Contact us', '/contact']])], [nav(MENU) + FOOT, nav(MENU) + FOOT]],
  'same-title': [['<main><h1>Ferns</h1></main>', '<main><h1>Palms</h1></main>'], ['<main><h1>Ferns</h1></main>', '<main><h1>Ferns</h1></main>']],
  'ways-to-find': [[nav(MENU), nav(MENU), nav(MENU)], [nav(MENU), nav(MENU) + '<a href=/map>Site map</a>', nav(MENU)]],
};

const served = new Map();
let posts = 0;
const server = createServer((req, res) => {
  if (req.method !== 'GET') posts += 1;
  if (/\.png$/.test(req.url)) { res.writeHead(200, { 'content-type': 'image/png' }); return res.end(PNG); }
  const html = served.get(req.url);
  res.writeHead(html ? 200 : 404, { 'content-type': 'text/html' });
  res.end(html ?? 'not found');
});
await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
const origin = `http://127.0.0.1:${server.address().port}`;
const browser = await chromium.launch();
const problems = [];
let checked = 0;
try {
  const context = await browser.newContext({ viewport: { width: 1280, height: 800 }, locale: 'en-GB', bypassCSP: true });
  const load = async (html) => {
    const path = `/${served.size}/orders`;
    served.set(path, html);
    const tab = await context.newPage();
    await tab.goto(origin + path);
    return tab;
  };
  const only = process.argv[2];
  const jobs = CASES.filter(([id]) => !only || id === only).map(([id, what, bad, certainty, wcag, ...good]) => async () => {
    const rule = rules.find((r) => r.id === id);
    for (const [html, isBad] of [...(bad ? [[bad, true]] : []), ...good.map((g) => [g, false])]) {
      const tab = await load(html);
      const found = await rule.run(tab, { signal: new AbortController().signal });
      checked += 1;
      const list = found.map((f) => `${f.certainty} ${f.wcag} ${f.selector}: ${f.detail}`).join('\n      ');
      if (isBad && !found.some((f) => f.wcag.includes(wcag) && (certainty === 'any' || f.certainty === certainty))) problems.push(`${id}, ${what}: expected ${certainty} ${wcag}, got\n      ${list || 'nothing'}`);
      if (!isBad && found.length) problems.push(`${id}, ${what}: false alarm on a good page\n      ${list}`);
      for (const f of found) if (id !== 'timing' && id !== 'form-errors') assert.equal(await tab.locator(f.selector).count(), 1, `${id} ${f.selector} finds one element`);
      await tab.close();
    }
  });
  const next = jobs.values();
  await Promise.all(Array.from({ length: 6 }, async () => { for (const job of next) await job(); }));
  for (const [id, sets] of Object.entries(SITE)) for (const [i, bodies] of sets.entries()) {
    if (only && id !== only) continue;
    const infos = [];
    for (const body of bodies) { const tab = await load(page(body).replace('<main>', '').replace(/<\/main>(?=<\/body>)/, '')); infos.push(await collectPageInfo(tab)); await tab.close(); }
    const found = await siteRules.find((r) => r.id === id).run(infos);
    checked += 1;
    if (Boolean(found.length) === Boolean(i)) problems.push(`${id}: ${i ? 'false alarm' : 'missed'} ${JSON.stringify(found)}`);
  }
  assert.equal(posts, 0, 'no rule sent anything');
} finally { await browser.close(); server.close(); }
console.log(problems.join('\n') || `ok: ${checked} pages`);
process.exitCode = problems.length ? 1 : 0;
