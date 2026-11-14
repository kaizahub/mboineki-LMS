
FROM nginx:alpine

# Copy LMS files
COPY . /usr/share/nginx/html/

# Copy Nginx configuration
COPY nginx.conf /etc/nginx/conf.d/default.conf

# Install the custom startup script
COPY docker-entrypoint.sh /usr/local/bin/start-nginx.sh

# Make the script executable
RUN chmod +x /usr/local/bin/start-nginx.sh

EXPOSE 80

# Generate runtime configuration before starting Nginx
CMD ["/usr/local/bin/start-nginx.sh"]

