# PhotoFrame Web credits

## Photography

- **Tokyo on film** · Five finished frame examples by **y_stone02**. The Web viewer and the README use the same JPEGs. The software dependency licenses below do not cover these photographs.
- **Fronalpstock** · [Fronalpstock big.jpg](https://commons.wikimedia.org/wiki/File:Fronalpstock_big.jpg) by Hannes Röst, [CC BY-SA 3.0](https://creativecommons.org/licenses/by-sa/3.0/). The bundled photograph is the 1,280 × 575 Wikimedia Commons thumbnail. The editor renders the border and text over a separate output. The editor screenshot also shows this sample with its caption and frame previews.
- **Camera logos** · No camera manufacturer logos are supplied. Import only images you have permission to use.

## Browser runtime

The [build script](standalone.mjs) reads the license files from the locked packages and embeds the notices in both HTML files in the `credits` template.

| Package | Version | License |
| --- | --- | --- |
| React, React DOM | 19.3.1 | MIT |
| scheduler | 0.28.0 | MIT |
| lucide-react | 1.68.0 | ISC and MIT for Feather-derived icons |
| exifr | 7.1.3 | MIT |
| fflate | 0.8.2 | MIT |

See [package-lock.json](package-lock.json) for package sources and integrity values.
