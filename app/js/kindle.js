(function (root) {
    'use strict';

    function isKindle() {
        return typeof root.kindle !== 'undefined' && root.kindle !== null;
    }

    function init() {
        if (!isKindle()) {
            return;
        }
        try {
            if (root.kindle.chrome && typeof root.kindle.chrome.setTitleBar === 'function') {
                root.kindle.chrome.setTitleBar('Chess', '');
            }
        } catch (e) {
            // Safe no-op on firmware differences
        }
    }

    function exitApp() {
        if (isKindle()) {
            try {
                if (root.kindle.appmgr && typeof root.kindle.appmgr.back === 'function') {
                    root.kindle.appmgr.back();
                    return true;
                }
            } catch (e) {
                // Fall through
            }
        }
        try {
            root.close();
        } catch (e2) {
            // Ignore in desktop browsers
        }
        return false;
    }

    root.KindleBridge = {
        isKindle: isKindle,
        init: init,
        exitApp: exitApp
    };
}(this));
