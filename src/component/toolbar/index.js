import { state } from '../state';
import { message } from '../message';

import { Button } from '../button';
import { ToolbarControl } from '../toolbarControl';

import './index.css';

const toolbar = {};

toolbar.current = null;

toolbar.ui = {
  hidden: false,
  restore: null,
  apply: () => {
    const html = document.querySelector('html');

    if (html) {
      html.classList.toggle('is-ui-hidden', toolbar.ui.hidden);
    }
  },
  hide: () => {
    toolbar.ui.hidden = true;
    toolbar.ui.apply();

    if (toolbar.ui.restore) {
      toolbar.ui.restore.button.focus();
    }
  },
  show: () => {
    toolbar.ui.hidden = false;
    toolbar.ui.apply();
  },
  toggle: () => {
    if (toolbar.ui.hidden) {
      toolbar.ui.show();
    } else {
      toolbar.ui.hide();
    }
  },
  mount: () => {
    if (!toolbar.ui.restore) {
      toolbar.ui.restore = new Button({
        title: message.get('toolbarShowUI'),
        text: message.get('toolbarShowUI'),
        srOnly: true,
        iconName: 'eye',
        classList: ['toolbar-ui-restore'],
        style: ['ring'],
        func: () => {
          toolbar.ui.show();
        }
      });
      toolbar.ui.restore.button.setAttribute('aria-label', message.get('toolbarShowUI'));
    }

    const body = document.querySelector('body');

    if (body && !body.contains(toolbar.ui.restore.button)) {
      body.appendChild(toolbar.ui.restore.button);
    }

    toolbar.ui.apply();
  }
};

toolbar.bar = {};

toolbar.bar.render = () => {

  toolbar.current = new ToolbarControl({
    onHideUI: toolbar.ui.hide
  });

  const body = document.querySelector('body');

  switch (state.get.current().toolbar.location) {

    case 'corner':

      body.appendChild(toolbar.current.toolbar());

      break;

  }

  toolbar.ui.mount();

};

toolbar.init = () => {
  toolbar.bar.render();
  toolbar.current.update.edit();
};

export { toolbar };
