const fs = require('fs');
const file = 'src/app/app.js';
let content = fs.readFileSync(file, 'utf8');

content = content.replace(/window\.location\.hash = 'folder-' \+ id;/g, "window.history.replaceState(null, null, '#folder-' + id);");
content = content.replace(/window\.location\.hash = 'set-' \+ id;/g, "window.history.replaceState(null, null, '#set-' + id);");
content = content.replace(/window\.location\.hash = 'set-' \+ activeId;/g, "window.history.replaceState(null, null, '#set-' + activeId);");
content = content.replace(/window\.location\.hash = 'set-' \+ activeId \+ '-quiz';/g, "window.history.replaceState(null, null, '#set-' + activeId + '-quiz');");
content = content.replace(/window\.location\.hash = 'set-' \+ activeId \+ '-play';/g, "window.history.replaceState(null, null, '#set-' + activeId + '-play');");

fs.writeFileSync(file, content);
console.log('Replaced hash assignments in app.js');
