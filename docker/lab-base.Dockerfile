FROM pytorch/pytorch:2.7.1-cuda12.8-cudnn9-devel

ENV DEBIAN_FRONTEND=noninteractive

# Pre-install SSH server, common CLI tools, JupyterLab, and code-server
# so lab containers boot immediately without runtime apt-get or curl delays.
RUN apt-get update -qq && \
    apt-get install -y -qq --no-install-recommends \
      openssh-server \
      curl \
      ca-certificates \
      git \
      vim \
      htop \
      tmux && \
    rm -rf /var/lib/apt/lists/* && \
    mkdir -p /var/run/sshd /workspace && \
    sed -i 's/#*PermitRootLogin.*/PermitRootLogin yes/' /etc/ssh/sshd_config && \
    sed -i 's/#*PasswordAuthentication.*/PasswordAuthentication yes/' /etc/ssh/sshd_config && \
    pip install --no-cache-dir -q jupyterlab && \
    curl -fsSL https://code-server.dev/install.sh | sh

WORKDIR /workspace
EXPOSE 22 8888 8080 6006
