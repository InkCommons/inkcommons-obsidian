import type { FormulaHost, FormulaRendering } from '@inkcommons/plugin';

/** The MathJax functions Obsidian exports. */
export interface MathJaxApi {
  loadMathJax(): Promise<void>;
  renderMath(source: string, display: boolean): HTMLElement;
  finishRenderMath(): Promise<void>;
}

/** The id of the stylesheet MathJax keeps for its CommonHTML output. */
const MATHJAX_STYLES = 'MJX-CHTML-styles';

/**
 * Renders LaTeX with Obsidian's MathJax, in display mode, in the document that shows the preview:
 * the main window or a popout window. MathJax writes its stylesheet in the main window, so a copy
 * goes to the popout window's head. A rendering with a MathJax error, or any failure, is reported as
 * failed so that the preview shows the LaTeX instead.
 */
export function mathJaxRenderer(api: MathJaxApi): NonNullable<FormulaHost['renderFormula']> {
  return async ({ latex, document }, { signal }): Promise<FormulaRendering> => {
    try {
      await api.loadMathJax();
      if (signal.aborted) return { status: 'failed', message: 'Cancelled.' };
      const rendered = api.renderMath(latex, true);
      const error = rendered.querySelector('mjx-merror, [data-mjx-error]');
      if (error) {
        // MathJax names the problem, for instance an undefined control sequence.
        const detail = (error.getAttribute('data-mjx-error') ?? error.getAttribute('title') ?? '').trim();
        return { status: 'failed', message: `MathJax could not render this LaTeX${detail ? `: ${detail}` : ''}.` };
      }
      await api.finishRenderMath();
      if (signal.aborted) return { status: 'failed', message: 'Cancelled.' };
      const source = rendered.ownerDocument;
      if (source !== document) {
        const styles = source.getElementById(MATHJAX_STYLES);
        if (styles) {
          document.getElementById(MATHJAX_STYLES)?.remove();
          document.head.append(document.importNode(styles, true));
        }
      }
      const element = document.adoptNode(rendered);
      element.classList.add('inkcommons-formula-math');
      // Screen readers and copy read the LaTeX.
      element.setAttribute('role', 'img');
      element.setAttribute('aria-label', latex);
      element.setAttribute('title', latex);
      return { status: 'rendered', element };
    } catch (error) {
      return { status: 'failed', message: error instanceof Error ? error.message : String(error) };
    }
  };
}
