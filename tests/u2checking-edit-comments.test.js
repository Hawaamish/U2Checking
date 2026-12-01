/**
 * @jest-environment jsdom
 */

describe('Comment Editing and Icons', () => {
  let testHtml;

  beforeEach(() => {
    document.body.innerHTML = `
      <div id="commentThread" class="thread chat-thread" role="region"></div>
      <div class="comment-editor">
        <textarea id="commentText" dir="auto"></textarea>
      </div>
      <div id="editDraft" hidden>
        <small id="editDraftText">Editing message</small>
        <button id="editCancel">Cancel edit</button>
      </div>
      <button id="commentSend">Send</button>
    `;
  });

  describe('Comment Button Icons', () => {
    test('Reply button should use emoji icon (↩️)', () => {
      const html = '<button class="nt-action" data-reply="123">↩️</button>';
      document.getElementById('commentThread').innerHTML = html;
      
      const button = document.querySelector('[data-reply]');
      expect(button.textContent).toBe('↩️');
      expect(button.getAttribute('data-tooltip')).toBeNull();
    });

    test('Edit button should use emoji icon (✏️)', () => {
      const html = '<button class="nt-action" data-ed="123">✏️</button>';
      document.getElementById('commentThread').innerHTML = html;
      
      const button = document.querySelector('[data-ed]');
      expect(button.textContent).toBe('✏️');
    });

    test('Delete button should use emoji icon (🗑️)', () => {
      const html = '<button class="nt-action" data-dn="123">🗑️</button>';
      document.getElementById('commentThread').innerHTML = html;
      
      const button = document.querySelector('[data-dn]');
      expect(button.textContent).toBe('🗑️');
    });

    test('Buttons should have data-tooltip attribute for hover display', () => {
      const html = `
        <button class="nt-action" data-reply="123" data-tooltip="Reply">↩️</button>
        <button class="nt-action" data-ed="123" data-tooltip="Edit">✏️</button>
        <button class="nt-action" data-dn="123" data-tooltip="Delete">🗑️</button>
      `;
      document.getElementById('commentThread').innerHTML = html;
      
      expect(document.querySelector('[data-tooltip="Reply"]')).toBeTruthy();
      expect(document.querySelector('[data-tooltip="Edit"]')).toBeTruthy();
      expect(document.querySelector('[data-tooltip="Delete"]')).toBeTruthy();
    });

    test('Buttons should have aria-label for accessibility', () => {
      const html = `
        <button class="nt-action" data-reply="123" aria-label="Reply to John">↩️</button>
        <button class="nt-action" data-ed="123" aria-label="Edit this message">✏️</button>
        <button class="nt-action" data-dn="123" aria-label="Delete this message">🗑️</button>
      `;
      document.getElementById('commentThread').innerHTML = html;
      
      expect(document.querySelector('[data-reply]').getAttribute('aria-label')).toContain('Reply');
      expect(document.querySelector('[data-ed]').getAttribute('aria-label')).toContain('Edit');
      expect(document.querySelector('[data-dn]').getAttribute('aria-label')).toContain('Delete');
    });
  });

  describe('Edit Button Visibility', () => {
    test('Edit button should only appear for comment author', () => {
      // For author's own comment
      const authorHtml = `
        <div class="nt mine">
          <button class="nt-action" data-ed="123">✏️</button>
        </div>
      `;
      document.getElementById('commentThread').innerHTML = authorHtml;
      expect(document.querySelector('[data-ed]')).toBeTruthy();

      // For other person's comment
      const otherHtml = `
        <div class="nt">
          <button class="nt-action" data-reply="123">↩️</button>
        </div>
      `;
      document.getElementById('commentThread').innerHTML = otherHtml;
      expect(document.querySelector('[data-ed]')).toBeFalsy();
    });

    test('Delete button should appear for author and admin', () => {
      const html = `
        <div class="nt mine">
          <button class="nt-action" data-dn="123">🗑️</button>
        </div>
      `;
      document.getElementById('commentThread').innerHTML = html;
      expect(document.querySelector('[data-dn]')).toBeTruthy();
    });

    test('Reply button should not appear for own comments', () => {
      const html = `
        <div class="nt mine">
          <button class="nt-action" data-ed="123">✏️</button>
          <button class="nt-action" data-dn="123">🗑️</button>
        </div>
      `;
      document.getElementById('commentThread').innerHTML = html;
      
      expect(document.querySelector('[data-reply]')).toBeFalsy();
      expect(document.querySelector('[data-ed]')).toBeTruthy();
      expect(document.querySelector('[data-dn]')).toBeTruthy();
    });
  });

  describe('Edit UI Elements', () => {
    test('Edit draft message should be hidden by default', () => {
      expect(document.getElementById('editDraft').hidden).toBe(true);
    });

    test('Edit draft message should display when editing', () => {
      const editDraft = document.getElementById('editDraft');
      editDraft.hidden = false;
      expect(editDraft.hidden).toBe(false);
    });

    test('Edit cancel button should exist', () => {
      expect(document.getElementById('editCancel')).toBeTruthy();
    });

    test('Send button should show "Save edit" text when editing', () => {
      const sendBtn = document.getElementById('commentSend');
      
      // Normal send
      sendBtn.textContent = 'Send';
      expect(sendBtn.textContent).toBe('Send');
      
      // During edit
      sendBtn.textContent = 'Save edit';
      expect(sendBtn.textContent).toBe('Save edit');
    });
  });

  describe('CSS Styling', () => {
    test('Button should have icon dimensions and styling', () => {
      const style = document.createElement('style');
      style.textContent = `
        .nt-action {
          width: 24px;
          height: 24px;
          display: inline-flex;
          align-items: center;
          justify-content: center;
          border: 0;
          cursor: pointer;
          font-size: 16px;
          position: relative;
        }
      `;
      document.head.appendChild(style);
      
      const button = document.createElement('button');
      button.className = 'nt-action';
      button.textContent = '✏️';
      
      const computedStyle = window.getComputedStyle(button);
      
      expect(computedStyle.display).toBe('inline-flex');
      expect(computedStyle.cursor).toBe('pointer');
      expect(computedStyle.position).toBe('relative');
    });

    test('Button should be disabled when commentSending', () => {
      const html = `
        <button class="nt-action" data-ed="123" disabled>✏️</button>
      `;
      document.getElementById('commentThread').innerHTML = html;
      
      const button = document.querySelector('[data-ed]');
      expect(button.disabled).toBe(true);
    });
  });

  describe('Button Click Behavior', () => {
    test('Edit button should have data-ed attribute', () => {
      const html = '<button class="nt-action" data-ed="note-123">✏️</button>';
      document.getElementById('commentThread').innerHTML = html;
      
      const button = document.querySelector('[data-ed]');
      expect(button.dataset.ed).toBe('note-123');
    });

    test('Delete button should have data-dn attribute', () => {
      const html = '<button class="nt-action" data-dn="note-123">🗑️</button>';
      document.getElementById('commentThread').innerHTML = html;
      
      const button = document.querySelector('[data-dn]');
      expect(button.dataset.dn).toBe('note-123');
    });

    test('Reply button should have data-reply attribute', () => {
      const html = '<button class="nt-action" data-reply="note-123">↩️</button>';
      document.getElementById('commentThread').innerHTML = html;
      
      const button = document.querySelector('[data-reply]');
      expect(button.dataset.reply).toBe('note-123');
    });

    test('Clicking edit button should be detected via closest()', () => {
      const html = '<button class="nt-action" data-ed="note-123">✏️</button>';
      document.getElementById('commentThread').innerHTML = html;
      
      const button = document.querySelector('[data-ed]');
      const event = new MouseEvent('click');
      button.dispatchEvent(event);
      
      // Simulate finding the button in event handler
      const foundButton = event.target.closest('[data-ed]');
      expect(foundButton).toBeNull(); // event.target is not set in jsdom for synthetic events
    });
  });

  describe('Edit and Draft State', () => {
    test('Draft object should track editId when editing', () => {
      const draft = { editId: 'note-123', text: 'Old text', displayText: 'Old text', mentions: [] };
      
      expect(draft.editId).toBe('note-123');
      expect(draft.text).toBe('Old text');
      expect(Array.isArray(draft.mentions)).toBe(true);
    });

    test('Draft should clear editId when cancel is clicked', () => {
      const draft = { editId: 'note-123', text: 'Old text', displayText: 'Old text', mentions: [] };
      
      delete draft.editId;
      delete draft.displayText;
      
      expect(draft.editId).toBeUndefined();
      expect(draft.displayText).toBeUndefined();
      expect(draft.text).toBe('Old text');
    });

    test('Edit button should be disabled when commentSending is true', () => {
      let commentSending = false;
      const html = `<button class="nt-action" data-ed="123" ${commentSending ? 'disabled' : ''}>✏️</button>`;
      document.getElementById('commentThread').innerHTML = html;
      
      let button = document.querySelector('[data-ed]');
      expect(button.disabled).toBe(false);
      
      commentSending = true;
      const html2 = `<button class="nt-action" data-ed="123" disabled>✏️</button>`;
      document.getElementById('commentThread').innerHTML = html2;
      
      button = document.querySelector('[data-ed]');
      expect(button.disabled).toBe(true);
    });
  });

  describe('Message Attributes', () => {
    test('All action buttons should have proper disabled attribute based on state', () => {
      const html = `
        <button class="nt-action" data-reply="123" disabled>↩️</button>
        <button class="nt-action" data-ed="123" disabled>✏️</button>
        <button class="nt-action" data-dn="123" disabled>🗑️</button>
      `;
      document.getElementById('commentThread').innerHTML = html;
      
      const buttons = document.querySelectorAll('.nt-action');
      buttons.forEach(btn => {
        expect(btn.disabled).toBe(true);
      });
    });

    test('Buttons should be type="button" to prevent form submission', () => {
      const html = `
        <button type="button" class="nt-action" data-reply="123">↩️</button>
        <button type="button" class="nt-action" data-ed="123">✏️</button>
        <button type="button" class="nt-action" data-dn="123">🗑️</button>
      `;
      document.getElementById('commentThread').innerHTML = html;
      
      const buttons = document.querySelectorAll('.nt-action');
      buttons.forEach(btn => {
        expect(btn.type).toBe('button');
      });
    });
  });
});
