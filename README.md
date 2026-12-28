# Djangart – zemljevid vzponov

Interaktivni zemljevid znanih odprav, vzponov in baznih taborov v gorovju Djangart (Kirgizija).
Gre za statično spletno stran (HTML + JavaScript, knjižnica [Leaflet](https://leafletjs.com/), podlage OpenTopoMap / OpenStreetMap / Esri), zato jo lahko brezplačno gostimo na GitHub Pages.

## Kako deluje

Vsi podatki so v datoteki [`expedition_reports.md`](expedition_reports.md). Stran ob vsakem nalaganju prebere to datoteko, zato je za posodobitev zemljevida dovolj urediti samo njo:

| Razdelek v `expedition_reports.md` | Na zemljevidu |
|---|---|
| `## Dostop in pomembne lokacije` | ikona prelaza (`Prelaz …`) ali rudnika (`Rudnik …`) |
| `## <ime odprave + leto>` z `* Basecamp: 41.7N, 78.9E` | ikona baznega tabora |
| `## Vrhovi z znanimi vzponi` | ikona vrha (rdeča ≥ 5000 m, oranžna < 5000 m) |
| `### Vrhovi z neznano lokacijo` | samo v stranskem seznamu |

Vzponi (`* Vzponi:` → `  - …`) se z vrhovi povežejo po imenu: če vrstica vzpona vsebuje ime vrha iz seznama vrhov (npr. `Pik Alexandra`), se šteje kot vzpon na ta vrh. Prečenje, ki omenja več vrhov, se šteje za vsakega od njih. Vzponi, ki jih ni mogoče povezati z nobenim vrhom, so izpisani na dnu stranskega seznama.

Pri urejanju upoštevajte obliko obstoječih vnosov: koordinate kot `41.6858606N, 79.0229431E`, višina v oklepaju kot `(5290m)`, enaka imena vrhov v seznamu vrhov in v vzponih.

## Podlaga brez napisov

Privzeta podlaga »Topografska brez napisov« nima nobenih napisov (OpenTopoMap ima imena vrhov in ledenikov v cirilici). Sestavljena je iz:

- senčenja reliefa (Esri World Hillshade),
- plastnic, ki jih brskalnik izračuna iz odprtih višinskih podatkov (AWS Terrain Tiles, SRTM) – koda v `js/terrain.js`,
- ledenikov, rek, jezer in državne meje iz OpenStreetMap, shranjenih v `basemap.geojson`.

OpenTopoMap, OpenStreetMap in satelitska podlaga so še vedno na voljo v izbirniku slojev.

## Cesta

Cesta Ak-Shyirak – prelaz Djangart – rudnik Togolok je shranjena v `road.geojson` (koordinate iz OpenStreetMap, © OpenStreetMap contributors, ODbL). Na zemljevidu je prikazana kot rumena črta in jo lahko skrijete v izbirniku slojev. Datoteka lahko vsebuje več črt (`LineString`), npr. če bi kasneje dodali še kakšno pot.

## Fotografije

Vsak vrh ima svojo mapo v `slike/` (ime vrha z malimi črkami in `_` namesto presledkov, npr. `slike/pik_alexandra/`). Vanjo dodamo slike, opise pa vpišemo v `description.txt` te mape, ena vrstica na sliko:

```
alexandra_01.jpg: Severna stena s smerjo Dutch Direct (2018)
```

Vir navedemo s spletnim naslovom na koncu opisa (npr. `– Vir: https://…`); na zemljevidu se prikaže kot povezava. Video z YouTuba dodamo tako, da namesto imena datoteke napišemo povezavo do videa:

```
https://www.youtube.com/watch?v=KvyVNC5YVDQ: Djangart Unchained – film o prvem vzponu
```

Vrstice, ki se začnejo z `#`, se ne upoštevajo. Vrstni red vrstic je vrstni red slik v galeriji.

Ker spletna stran ne more sama prebrati vsebine map, je treba po vsaki spremembi slik ali opisov zagnati:

```
python3 tools/build_photos.py
```

Skripta ustvari `photos.json`, ki ga stran prebere, in opozori na slike brez opisa ter opise brez slike. Slike se prikažejo kot galerija v oknu vrha in v podrobnostih vrha v seznamu. Priporočljivo je slike pred dodajanjem pomanjšati (npr. na ~1600 px), ker ima GitHub Pages omejitev velikosti repozitorija (~1 GB).

## Lokalni zagon

Brskalnik ne dovoli branja datotek, če stran odprete neposredno (`file://`), zato jo zaženite prek lokalnega strežnika:

```sh
python3 -m http.server
```

in odprite <http://localhost:8000>.

## Objava na GitHub Pages

1. Ustvarite repozitorij na GitHubu in vanj naložite vse datoteke iz te mape.
2. V repozitoriju odprite **Settings → Pages**, pod **Source** izberite **Deploy from a branch**, veja `main`, mapa `/ (root)`.
3. Po minuti ali dveh bo stran dostopna na `https://<uporabnik>.github.io/<repozitorij>/`.

Opomba: pri brezplačnem računu mora biti repozitorij za GitHub Pages javen (zasebni repozitoriji s Pages zahtevajo plačljiv paket). Stran ni nikjer oglaševana, je pa dostopna vsakomur, ki pozna povezavo.
