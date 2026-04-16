/* ===================================================
   TOTP Library - Pure JavaScript (RFC 6238)
   Time-based One-Time Password Implementation
   =================================================== */
const TOTP = (() => {
    // Base32 alphabet (RFC 4648)
    const BASE32 = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ234567';

    // SHA-1 HMAC implementation (minimal)
    function sha1(str) {
        function leftRotate(val, shift) {
            return (val << shift) | (val >>> (32 - shift));
        }
        const words = [];
        for (let i = 0; i < str.length * 8; i += 8) {
            words[i >> 5] |= (str.charCodeAt(i / 8) & 0xFF) << (24 - (i % 32));
        }
        words[str.length * 8 >> 5] |= 0x80 << (24 - (str.length * 8 % 32));
        words[(((str.length * 8) + 64) >> 9) << 4] = 0x0FFFFFFFF;

        let a = 0x67452301, b = 0xEFCDAB89, c = 0x98BADCFE, d = 0x10325476, e = 0xC3D2E1F0;
        for (let i = 0; i < words.length; i += 16) {
            const oa = a, ob = b, oc = c, od = d, oe = e;
            for (let j = 0; j < 80; j++) {
                let f, k;
                if (j < 20) { f = (b & c) | (~b & d); k = 0x5A827999; }
                else if (j < 40) { f = b ^ c ^ d; k = 0x6ED9EBA1; }
                else if (j < 60) { f = (b & c) | (b & d) | (c & d); k = 0x8F1BBCDC; }
                else { f = b ^ c ^ d; k = 0xCA62C1D6; }
                const temp = (leftRotate(a, 5) + f + e + k + (words[i + j] || 0)) & 0x0FFFFFFFF;
                e = d; d = c; c = leftRotate(b, 30); b = a; a = temp;
            }
            a = (a + oa) & 0x0FFFFFFFF;
            b = (b + ob) & 0x0FFFFFFFF;
            c = (c + oc) & 0x0FFFFFFFF;
            d = (d + od) & 0x0FFFFFFFF;
            e = (e + oe) & 0x0FFFFFFFF;
        }
        return [a, b, c, d, e].map(v => v.toString(16).padStart(8, '0')).join('');
    }

    // HMAC-SHA1
    function hmacSha1(key, message) {
        const blockSize = 64;
        if (key.length > blockSize) key = sha1(key);
        while (key.length < blockSize) key += '\x00';
        const ipad = key.split('').map((c, i) => String.fromCharCode(c.charCodeAt(0) ^ 0x36)).join('');
        const opad = key.split('').map((c, i) => String.fromCharCode(c.charCodeAt(0) ^ 0x5C)).join('');
        return sha1(opad + sha1(ipad + message));
    }

    // Base32 decode
    function base32Decode(str) {
        str = str.replace(/=+$/, '').toUpperCase();
        let bits = '';
        for (const ch of str) {
            const val = BASE32.indexOf(ch);
            if (val === -1) continue;
            bits += val.toString(2).padStart(5, '0');
        }
        const bytes = [];
        for (let i = 0; i + 8 <= bits.length; i += 8) {
            bytes.push(parseInt(bits.substring(i, i + 8), 2));
        }
        return bytes;
    }

    // Base32 encode
    function base32Encode(bytes) {
        let bits = '';
        for (const b of bytes) bits += b.toString(2).padStart(8, '0');
        let result = '';
        for (let i = 0; i + 5 <= bits.length; i += 5) {
            result += BASE32[parseInt(bits.substring(i, i + 5), 2)];
        }
        while (result.length % 8 !== 0) result += '=';
        return result;
    }

    // Generate random secret (20 bytes = 160 bits)
    function generateSecret(length = 20) {
        const bytes = new Uint8Array(length);
        if (typeof crypto !== 'undefined' && crypto.getRandomValues) {
            crypto.getRandomValues(bytes);
        } else {
            for (let i = 0; i < length; i++) bytes[i] = Math.floor(Math.random() * 256);
        }
        return base32Encode(Array.from(bytes));
    }

    // Generate TOTP code
    function generate(secret, period = 30, digits = 6) {
        try {
            const key = base32Decode(secret);
            const keyBytes = key.map(b => String.fromCharCode(b)).join('');
            const counter = Math.floor(Date.now() / 1000 / period);
            const counterBytes = new Uint8Array(8);
            // Big-endian counter
            let tmp = counter;
            for (let i = 7; i >= 0; i--) {
                counterBytes[i] = tmp & 0xFF;
                tmp = Math.floor(tmp / 256);
            }
            const counterStr = Array.from(counterBytes).map(b => String.fromCharCode(b)).join('');
            const hmac = hmacSha1(keyBytes, counterStr);

            // Get offset from last nibble
            const offset = parseInt(hmac.substring(hmac.length - 1), 16);
            const binary = (parseInt(hmac.substring(offset * 2, (offset + 1) * 2), 16) & 0x7FFFFFFF);
            const otp = binary % Math.pow(10, digits);
            return otp.toString().padStart(digits, '0');
        } catch (e) {
            console.error('TOTP generate error:', e);
            return '';
        }
    }

    // Verify TOTP code (allows 1 period before/after for clock drift)
    function verify(secret, code, period = 30, digits = 6, window = 1) {
        for (let i = -window; i <= window; i++) {
            const timeShift = i * period * 1000;
            try {
                const key = base32Decode(secret);
                const keyBytes = key.map(b => String.fromCharCode(b)).join('');
                const counter = Math.floor((Date.now() + timeShift) / 1000 / period);
                const counterBytes = new Uint8Array(8);
                let tmp = counter;
                for (let j = 7; j >= 0; j--) { counterBytes[j] = tmp & 0xFF; tmp = Math.floor(tmp / 256); }
                const counterStr = Array.from(counterBytes).map(b => String.fromCharCode(b)).join('');
                const hmac = hmacSha1(keyBytes, counterStr);
                const offset = parseInt(hmac.substring(hmac.length - 1), 16);
                const binary = (parseInt(hmac.substring(offset * 2, (offset + 1) * 2), 16) & 0x7FFFFFFF);
                const otp = (binary % Math.pow(10, digits)).toString().padStart(digits, '0');
                if (otp === code) return true;
            } catch (e) { continue; }
        }
        return false;
    }

    // Generate otpauth URI for Google Authenticator
    function generateURI(secret, issuer = 'UjianKu', account = 'admin') {
        const encodedIssuer = encodeURIComponent(issuer);
        const encodedAccount = encodeURIComponent(account);
        return `otpauth://totp/${encodedIssuer}:${encodedAccount}?secret=${secret}&issuer=${encodedIssuer}&algorithm=SHA1&digits=6&period=30`;
    }

    return { generateSecret, generate, verify, generateURI, base32Encode, base32Decode };
})();
