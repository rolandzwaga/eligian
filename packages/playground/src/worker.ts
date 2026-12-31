/**
 * The web worker of the playground: the language server of the VS Code extension as it is, and the
 * compiler. In this order: the port has to listen first.
 */
import './playground-port.js';
import '../../extension/src/language/main.js';
