# PhotoFrame Web credits

## Photography

- **Japan on film** · Four Tokyo prints and one Hakone print by **y_stone02** appear in the README only. The software dependency licenses below do not cover these photographs.
- **Camera logos** · The Nikon mark appears within the finished Hakone photograph. The editor does not include a standalone camera logo library. Import only images you have permission to use.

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
