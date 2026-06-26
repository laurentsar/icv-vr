# ICV-VR — Ligne du temps en réalité virtuelle

Appli **WebXR** (A-Frame) pour le travail **ICV** (Intégration du Cycle de la Vie / *Lifespan Integration*).
On ajoute des images de sa ligne du temps (passé → présent), puis on les parcourt en VR ; le mode
**traversée** répète le passage sur la ligne, comme en séance ICV.

- 🥽 **Casque** : Meta Quest 2 / 3 / Pro (navigateur Quest = WebXR natif).
- 🔒 **100% local** : images stockées en **IndexedDB** sur le casque. Rien n'est envoyé en ligne.
- 📴 **Hors-ligne** : PWA installable, fonctionne sans réseau après le 1er chargement.

> ⚠️ WebXR immersif **exige HTTPS**. Sur `http://…` (ex: IP locale) le mode VR est bloqué par le navigateur.
> → héberger sur **GitHub Pages** (HTTPS gratuit) ou un domaine HTTPS (DuckDNS sur HA, etc.).

## Utilisation

1. Ouvrir l'URL HTTPS dans le **navigateur du casque**.
2. (Optionnel) menu **⋮ → Installer / Ajouter à l'accueil** pour l'avoir en appli.
3. **+ Ajouter des images**, mettre une légende + une date, ordonner (▲▼ ou *Trier par date*).
4. **🥽 Entrer en VR** (ou *Aperçu 3D* sur PC pour tester sans casque).

### Commandes en VR
| Action | Manette | Clavier (aperçu) |
|---|---|---|
| Démarrer / pause traversée | **gâchette** | **Espace** |
| Recommencer le passage | **A / X** | **R** |
| Avancer / reculer manuel | **joystick** (haut/bas) | **ZQSD / flèches** |

Le compteur **« Passage : N »** s'affiche devant soi.

### Réglages (dans le menu)
- Espacement des images, vitesse de traversée, hauteur des images.
- **Vignette anti-nausée** pendant le mouvement (recommandé).

## Déploiement GitHub Pages

```bash
# depuis ~/icv-vr (repo statique, aucun build)
git init && git add -A && git commit -m "ICV-VR v1"
gh repo create laurentsar/icv-vr --private --source=. --push
# Activer Pages : Settings → Pages → Branch: main / root
# (ou) gh api -X POST repos/laurentsar/icv-vr/pages -f source.branch=main -f source.path=/
```
URL : `https://laurentsar.github.io/icv-vr/`

## Structure
```
index.html   scène A-Frame + UI 2D
app.js       IndexedDB, gestion images, composant de traversée ICV
styles.css   UI 2D
manifest.webmanifest / sw.js   PWA + offline (cache la coque + A-Frame CDN)
img/         icônes PWA
```

## Idées d'évolution
- Charger les images depuis le **NAS Synology** (API FileStation, comme MaBiblio).
- Protocoles ICV multiples (ligne « naissance », attachement) = plusieurs ensembles d'images.
- Sons d'ambiance / repères audio à chaque passage.
- Mode « pose libre » : déplacer/saisir une image à la manette.
