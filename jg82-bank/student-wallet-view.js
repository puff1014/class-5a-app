import originalView from './showcase/v16.html?raw';
import walletStyles from './student-wallet-view.css?inline';

const currencies = [
  {key:'gold',name:'金幣',symbol:'羅盤'},
  {key:'silver',name:'銀幣',symbol:'風帆'},
  {key:'bronze',name:'銅幣',symbol:'嫩芽'},
];
const coinImages = new Map(Array.from(
  originalView.matchAll(/^  (gold|silver|bronze): '(data:image\/webp;base64,[A-Za-z0-9+/=]+)'/gm),
  ([,key,image])=>[key,image],
));
const formatCount = new Intl.NumberFormat('zh-TW');

export function createStudentWalletView(host, refresh) {
  const original = document.createElement('template');
  original.innerHTML = originalView;
  const layout = original.content.querySelector('#home-page .overview').cloneNode(true);
  const title = layout.querySelector('#account-title');
  const coins = layout.querySelector('#coins');
  layout.querySelector('.account-summary').remove();
  layout.querySelector('#deposit-summary').remove();
  layout.querySelector('.wallet-head h3').textContent = '訂正存簿・115 學年度';

  const refreshButton = document.createElement('button');
  refreshButton.type = 'button';
  refreshButton.className = 'wallet-update';
  refreshButton.textContent = '更新幣數';
  refreshButton.addEventListener('click',refresh);
  layout.querySelector('.wallet-controls').replaceChildren(refreshButton);

  coins.setAttribute('aria-live','polite');
  const amounts = currencies.map(({key,name,symbol})=>{
    const tile = document.createElement('div');
    tile.className = 'coin coin--'+key;
    const image = document.createElement('img');
    image.alt = '';
    image.src = coinImages.get(key);
    const detail = document.createElement('div');
    const label = document.createElement('span');
    label.textContent = name+' ';
    const emblem = document.createElement('span');
    emblem.className = 'symbol';
    emblem.textContent = symbol;
    label.append(emblem);
    const amount = document.createElement('strong');
    amount.dataset.coin = key;
    const unit = document.createElement('small');
    unit.textContent = '枚';
    detail.append(label,amount,unit);
    tile.append(image,detail);
    coins.append(tile);
    return {key,amount};
  });

  const style = document.createElement('style');
  style.textContent = original.content.querySelector('style').textContent.replace(/:root\b/g,':host')+walletStyles;
  host.attachShadow({mode:'open'}).append(style,layout);
  return {
    render(data,busy) {
      host.hidden = !data;
      refreshButton.disabled = busy;
      title.textContent = data ? (data.studentName || data.seat+' 號')+'的存簿' : '';
      for (const {key,amount} of amounts) {
        amount.textContent = data ? formatCount.format(data.wallet[key]) : '';
      }
    },
  };
}
