import fs from 'node:fs';
import path from 'node:path';

const dist = path.resolve('dist');
const indexPath = path.join(dist, 'index.html');
if (!fs.existsSync(indexPath)) {
  console.error('No hi ha dist/index.html. Executa primer expo export --platform web.');
  process.exit(1);
}

// GitHub Pages serveix 404.html quan algú obre o refresca /entrenador o /nova-contrasenya.
// El correu de Supabase torna amb #access_token o ?code=. Es desa abans que el router netegi l'adreça.
const html = fs.readFileSync(indexPath, 'utf8');
const stash = `<script>(function(){try{var h=location.href;if(/access_token=|refresh_token=|[?&#]code=|token_hash=/.test(h)){sessionStorage.setItem('ritme.recovery-href',h)}}catch(e){}})();</script>`;
const withStash = html.includes('ritme.recovery-href') ? html : html.replace(/<head[^>]*>/, (head) => `${head}${stash}`);
fs.writeFileSync(indexPath, withStash);
fs.writeFileSync(path.join(dist, '404.html'), withStash);
fs.writeFileSync(path.join(dist, '.nojekyll'), '');
console.log('Preparat per a GitHub Pages: 404.html i .nojekyll');
