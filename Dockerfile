FROM nginx:latest

# Valores por defecto (sobrescribibles en despliegue vía docker-compose/.env)
ENV DEFAULT_LANGUAGE=English
ENV DEFAULT_SERVER_TYPE=Emby
ENV DEFAULT_SERVER_URL=""
ENV ARTWORK_CACHE_PATH=/var/cache/walkman/artwork.sqlite3

# Servicio de portadas animadas (solo biblioteca estándar de Python)
RUN apt-get update \
    && apt-get install -y --no-install-recommends python3 \
    && rm -rf /var/lib/apt/lists/*

COPY ./index.html /usr/share/nginx/html/index.html
COPY ./css /usr/share/nginx/html/css
COPY ./js /usr/share/nginx/html/js
COPY ./artwork /usr/share/nginx/html/artwork
COPY ./sounds /usr/share/nginx/html/sounds
COPY ./vendor /usr/share/nginx/html/vendor
COPY ./manifest.json /usr/share/nginx/html
COPY ./version.json /usr/share/nginx/html
COPY ./sw.js /usr/share/nginx/html
COPY ./icons /usr/share/nginx/html/icons
COPY ./images /usr/share/nginx/html/images
COPY ./backgrounds /usr/share/nginx/html/backgrounds
COPY ./config.js.template /usr/share/nginx/html/config.js.template

# API de portadas en Python detrás de Nginx
COPY ./server/artwork.py /usr/local/bin/walkman-artwork.py
COPY ./nginx/artwork.conf /etc/nginx/conf.d/default.conf
COPY ./docker-entrypoint.sh /docker-entrypoint-walkman.sh

EXPOSE 80

ENTRYPOINT ["/docker-entrypoint-walkman.sh"]
CMD ["nginx", "-g", "daemon off;"]
