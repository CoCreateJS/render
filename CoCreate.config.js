module.exports = {
    "organizationId": "",
    "key": "",
    "host": "",
    "sources": [
        {
            "array": "files",
            "object": {
                "name": "index.html",
                "path": "/docs/render",
                "pathname": "/docs/render/index.html",
                "src": "{{./docs/index.html}}",
                "host": [
                    "*"
                ],
                "directory": "render",
                "content-type": "{{content-type}}",
                "public": "true"
            }
        }
    ]
};