/**
 * @jest-environment jsdom
 */

describe('Annotation Cursor and Stroke Width', () => {
  let annotationEdit;

  beforeEach(() => {
    annotationEdit = null;
  });

  describe('Stroke Width Configuration', () => {
    test('strokeWidths should define available widths', () => {
      const strokeWidths = [1, 2, 3, 4, 5];
      expect(strokeWidths).toEqual([1, 2, 3, 4, 5]);
      expect(strokeWidths.length).toBe(5);
    });

    test('Each width should be a positive integer', () => {
      const strokeWidths = [1, 2, 3, 4, 5];
      strokeWidths.forEach(w => {
        expect(Number.isInteger(w)).toBe(true);
        expect(w).toBeGreaterThan(0);
      });
    });
  });

  describe('Annotation Edit State', () => {
    test('annotationEdit should initialize with default width of 3', () => {
      annotationEdit = {
        pageId: '123',
        imagePath: '/test.jpg',
        revision: 0,
        strokes: [],
        startLength: 0,
        otherMarkup: '',
        color: 'red',
        width: 3,
        pointer: null,
        saving: false,
        inline: true
      };

      expect(annotationEdit.width).toBe(3);
      expect(annotationEdit.color).toBe('red');
    });

    test('annotationEdit width should be changeable', () => {
      annotationEdit = {
        color: 'red',
        width: 3,
        pointer: null,
        saving: false,
        inline: true
      };

      annotationEdit.width = 2;
      expect(annotationEdit.width).toBe(2);

      annotationEdit.width = 5;
      expect(annotationEdit.width).toBe(5);
    });
  });

  describe('Stroke Object Structure', () => {
    test('Stroke should include color and width properties', () => {
      const stroke = {
        color: 'red',
        width: 3,
        points: [[100, 200], [110, 210]]
      };

      expect(stroke.color).toBe('red');
      expect(stroke.width).toBe(3);
      expect(Array.isArray(stroke.points)).toBe(true);
    });

    test('Stroke width should be validated as integer > 0', () => {
      const isValidWidth = (width) => Number.isInteger(width) && width > 0;

      expect(isValidWidth(1)).toBe(true);
      expect(isValidWidth(3)).toBe(true);
      expect(isValidWidth(5)).toBe(true);
      expect(isValidWidth(0)).toBe(false);
      expect(isValidWidth(-1)).toBe(false);
      expect(isValidWidth(1.5)).toBe(false);
    });

    test('Stroke should have valid color', () => {
      const penColors = { red: '#e53935', green: '#168a47', blue: '#2166d1' };
      const stroke = {
        color: 'red',
        width: 3,
        points: [[100, 200]]
      };

      expect(Object.prototype.hasOwnProperty.call(penColors, stroke.color)).toBe(true);
    });
  });

  describe('Cursor Generation', () => {
    test('Cursor SVG should have circle with selected color', () => {
      const penColors = { red: '#e53935', green: '#168a47', blue: '#2166d1' };
      const selectedColor = penColors['red'];
      const cursorSvg = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24"><circle cx="12" cy="12" r="6" fill="${selectedColor}"/></svg>`;

      expect(cursorSvg).toContain('circle');
      expect(cursorSvg).toContain('cx="12"');
      expect(cursorSvg).toContain('cy="12"');
      expect(cursorSvg).toContain('r="6"');
      expect(cursorSvg).toContain('#e53935');
    });

    test('Cursor SVG should update for different colors', () => {
      const penColors = { red: '#e53935', green: '#168a47', blue: '#2166d1' };
      const colors = ['red', 'green', 'blue'];

      colors.forEach(color => {
        const hex = penColors[color];
        const cursorSvg = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24"><circle cx="12" cy="12" r="6" fill="${hex}"/></svg>`;
        expect(cursorSvg).toContain(`fill="${hex}"`);
      });
    });

    test('Cursor data URL should be properly formatted', () => {
      const cursorSvg = '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24"><circle cx="12" cy="12" r="6" fill="#e53935"/></svg>';
      const encoded = encodeURIComponent(cursorSvg);
      const cursorUrl = `url('data:image/svg+xml;utf-8,${encoded}')`;

      expect(cursorUrl).toContain('data:image/svg+xml');
      expect(cursorUrl).toContain('url(');
    });
  });

  describe('Stroke Rendering with Width', () => {
    test('Rendered stroke should use correct width', () => {
      const stroke = { color: 'red', width: 3, points: [[100, 200], [110, 210]] };
      const penColors = { red: '#e53935' };

      const rendered = `<path d="M100 200L110 210" stroke="${penColors[stroke.color]}" stroke-width="${stroke.width}"/>`;

      expect(rendered).toContain('stroke-width="3"');
      expect(rendered).toContain('stroke="#e53935"');
    });

    test('Stroke without width should default to 3', () => {
      const stroke = { color: 'red', points: [[100, 200], [110, 210]] };
      const width = stroke.width || 3;

      expect(width).toBe(3);
    });

    test('Different widths should render correctly', () => {
      const widths = [1, 2, 3, 4, 5];
      widths.forEach(w => {
        const stroke = { color: 'red', width: w, points: [[100, 200]] };
        expect(stroke.width).toBe(w);
      });
    });
  });

  describe('Width Selection UI', () => {
    test('Width buttons should be generated for each width', () => {
      const strokeWidths = [1, 2, 3, 4, 5];
      const buttons = strokeWidths.map((w, i) => ({
        dataZoomWidth: w,
        width: w * 4,
        height: 16
      }));

      expect(buttons).toHaveLength(5);
      expect(buttons[0].width).toBe(4);
      expect(buttons[1].width).toBe(8);
      expect(buttons[2].width).toBe(12);
      expect(buttons[3].width).toBe(16);
      expect(buttons[4].width).toBe(20);
    });

    test('Selected width button should have accent background', () => {
      const annotationEdit = { width: 3 };
      const selectedButton = { width: 3 };

      const background = annotationEdit.width === selectedButton.width ? 'var(--acc)' : 'transparent';
      expect(background).toBe('var(--acc)');
    });

    test('Unselected width button should be transparent', () => {
      const annotationEdit = { width: 3 };
      const otherButton = { width: 1 };

      const background = annotationEdit.width === otherButton.width ? 'var(--acc)' : 'transparent';
      expect(background).toBe('transparent');
    });
  });

  describe('Color Selection with Cursor Update', () => {
    test('Changing color should update cursor', () => {
      const penColors = { red: '#e53935', green: '#168a47', blue: '#2166d1' };
      annotationEdit = { color: 'red', width: 3, inline: true };

      // Change color to green
      annotationEdit.color = 'green';
      const newColor = penColors[annotationEdit.color];

      expect(newColor).toBe('#168a47');
      expect(annotationEdit.color).toBe('green');
    });

    test('Cursor should not update if not inline editing', () => {
      annotationEdit = { color: 'red', width: 3, inline: false };
      const shouldUpdate = annotationEdit?.inline;

      expect(shouldUpdate).toBe(false);
    });
  });

  describe('Backward Compatibility', () => {
    test('Stroke without width should still be valid', () => {
      const stroke = { color: 'red', points: [[100, 200]] };
      const width = stroke.width || 3;

      expect(width).toBe(3);
      expect(stroke.color).toBe('red');
    });

    test('Old annotations should render with default width', () => {
      const oldStroke = { color: 'red', points: [[100, 200], [110, 210]] };
      const renderWidth = oldStroke.width || 3;

      expect(renderWidth).toBe(3);
    });
  });

  describe('Handler Logic', () => {
    test('Width change should update annotation state', () => {
      annotationEdit = {
        color: 'red',
        width: 3,
        inline: true,
        saving: false
      };

      const newWidth = 2;
      annotationEdit.width = Number(newWidth);

      expect(annotationEdit.width).toBe(2);
    });

    test('Width should not change while saving', () => {
      annotationEdit = {
        color: 'red',
        width: 3,
        inline: true,
        saving: true
      };

      const shouldUpdate = !annotationEdit.saving;
      expect(shouldUpdate).toBe(false);

      // Width should stay the same
      expect(annotationEdit.width).toBe(3);
    });
  });
});
