#!/usr/bin/env python3
"""Monta dist/observabilidade.html a partir de src/.

src/deck.html      estilos, os slides e os marcadores /*ENGINE*/ e /*APP*/
src/opening-engine.js  motor da animação de abertura (Monitoring vs Observability)
src/app.js         navegação, tela cheia, modos, sincronização, enquete e slides interativos

Uso: python3 build.py
"""
from pathlib import Path

root = Path(__file__).resolve().parent
deck = (root / 'src' / 'deck.html').read_text(encoding='utf-8')
engine = (root / 'src' / 'opening-engine.js').read_text(encoding='utf-8')
app = (root / 'src' / 'app.js').read_text(encoding='utf-8')

for marker in ('/*ENGINE*/', '/*APP*/'):
    if deck.count(marker) != 1:
        raise SystemExit(f'src/deck.html precisa ter {marker} exatamente uma vez')

out = deck.replace('/*ENGINE*/', engine).replace('/*APP*/', app)
dist = root / 'dist'
dist.mkdir(exist_ok=True)
(dist / 'observabilidade.html').write_text(out, encoding='utf-8')
print(f'dist/observabilidade.html ({len(out):,} bytes)')
