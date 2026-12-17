export {
  hasMountedKeyedDom as hasMountedHomeDom,
  updateKeyedDom as updateHomeDom,
  registerHomeDomNodes,
  unchangedHomeRowMarkup
} from "../../components/keyedDomUpdate.js";

// Background Home updates often reproduce the mounted markup exactly. The
// navigation model, listeners and image index are still valid in that case;
// only a real markup change or an invalidated model needs the DOM-derived setup.
export function shouldRefreshHomeDomDerivedSetup({
  markupUnchanged = false,
  navigationModelValid = false
} = {}) {
  return !markupUnchanged || !navigationModelValid;
}
