document.getElementById('ccDeny').addEventListener('click', () => { fetch('/cookie?choice=deny', { method: 'POST' }); document.querySelector('.cc-window').remove(); });
document.getElementById('ccAccept').addEventListener('click', () => { fetch('/cookie?choice=accept', { method: 'POST' }); document.querySelector('.cc-window').remove(); });
