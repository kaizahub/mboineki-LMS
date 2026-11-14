
FROM nginx:alpine

# Copy the existing LMS files into the web server directory
COPY . /usr/share/nginx/html/

# Use the custom Nginx configuration
COPY nginx.conf /etc/nginx/conf.d/default.conf

EXPOSE 80

CMD ["nginx", "-g", "daemon off;"]
